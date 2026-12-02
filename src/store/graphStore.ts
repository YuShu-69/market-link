import { create } from 'zustand';
import type {
  DataSourceMode,
  GraphState,
  MarketEdge,
  MarketNode,
  PropagationConfig,
  PropagationResult,
  Scenario,
  TraceStep,
} from '../types';
import { createDefaultGraph } from '../config/defaultGraph';
import { DEFAULT_PROPAGATION } from '../config/categories';
import { propagateBatch } from '../engine/propagate';

const SCENARIO_KEY = 'market-link:scenarios';
const HISTORY_LIMIT = 50;

function cloneGraph(g: GraphState): GraphState {
  return {
    nodes: Object.fromEntries(Object.entries(g.nodes).map(([k, v]) => [k, { ...v }])),
    edges: g.edges.map((e) => ({ ...e })),
  };
}

function loadScenarios(): Scenario[] {
  try {
    const raw = localStorage.getItem(SCENARIO_KEY);
    return raw ? (JSON.parse(raw) as Scenario[]) : [];
  } catch {
    return [];
  }
}

function persistScenarios(list: Scenario[]): void {
  try {
    localStorage.setItem(SCENARIO_KEY, JSON.stringify(list));
  } catch {
    /* 存储不可用时静默降级 */
  }
}

/** 应用运行模式：沙盘手推 / 模拟数据自动驱动 */
export type AppMode = 'sandbox' | 'simulation';

/** 视图模式：2D 平面脑图 / 3D 球形星系 */
export type ViewMode = '2d' | '3d';

interface GraphStore {
  viewMode: ViewMode;
  graph: GraphState;
  past: GraphState[];
  future: GraphState[];
  cfg: PropagationConfig;
  selectedId: string | null;
  mode: AppMode;
  datasourceMode: DataSourceMode;
  scenarioName: string;
  traces: Record<string, TraceStep[]>;
  activeEdgeIds: string[];
  highlightNodeIds: string[];
  scenarios: Scenario[];
  categoryFilter: string | null;
  searchQuery: string;
  /** 搜索提交计数器：每次提交（含重复词）自增，用于触发 3D 相机的重新聚焦 */
  searchNonce: number;
  /** 缩放指令：delta=1 放大 / -1 缩小 / 0 重置视图；nonce 每次自增保证重复按键也触发 */
  zoomCommand: { delta: number; nonce: number };

  // 操作
  setViewMode: (mode: ViewMode) => void;
  setNodeChange: (id: string, changePercent: number) => void;
  /** V2：一次性应用 AI 分析结果（新增节点/边 + 多节点涨跌），整批触发联动并入一次撤销栈 */
  applyAIImpacts: (payload: {
    newNodes: MarketNode[];
    newEdges: MarketEdge[];
    triggers: Array<{ id: string; delta: number }>;
  }) => void;
  /** V2：复演一条历史 AI 变更（跨会话恢复被刷新的新增节点/边与涨跌幅） */
  replayChange: (change: {
    addedNodes: MarketNode[];
    addedEdges: MarketEdge[];
    modifiedNodes: Array<{ id: string; before: number; after: number }>;
  }) => { restoredNodes: number; restoredEdges: number; restoredChanges: number };
  applyQuotes: (quotes: Record<string, number>) => void;
  applyScenarioBaseline: (baseline: Record<string, number>) => void;
  setCfg: (patch: Partial<PropagationConfig>) => void;
  selectNode: (id: string | null) => void;
  setMode: (mode: AppMode) => void;
  setDatasourceMode: (mode: DataSourceMode) => void;
  setScenarioName: (name: string) => void;
  setCategoryFilter: (cat: string | null) => void;
  setSearchQuery: (q: string) => void;
  /** 提交搜索（区别于实时输入）：写入查询并自增计数器 */
  submitSearch: (q: string) => void;
  /** 请求画布缩放（由快捷键 / 按钮触发），2D 与 3D 画布各自监听执行 */
  requestZoom: (delta: number) => void;
  clearHighlight: () => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  addNode: (node: MarketNode) => void;
  deleteNode: (id: string) => void;
  toggleNodeHidden: (id: string) => void;
  addEdge: (edge: MarketEdge) => void;
  deleteEdge: (id: string) => void;
  updateEdge: (id: string, patch: Partial<MarketEdge>) => void;
  saveScenario: (name: string) => void;
  loadScenario: (name: string) => void;
  deleteScenario: (name: string) => void;
}

/** 手动调控（多因子一次性生效的语义）：以触发节点为源做一次批量传导，写回全图增量 */
function applyPropagation(
  graph: GraphState,
  triggers: Array<{ id: string; delta: number }>,
  cfg: PropagationConfig,
): { graph: GraphState; result: PropagationResult } {
  const next = cloneGraph(graph);
  const result = propagateBatch(next, triggers, cfg);
  for (const [id, d] of Object.entries(result.deltas)) {
    if (next.nodes[id]) {
      next.nodes[id].changePercent = +(next.nodes[id].changePercent + d).toFixed(2);
    }
  }
  return { graph: next, result };
}

export const useGraphStore = create<GraphStore>((set, get) => ({
  viewMode: '3d',
  graph: createDefaultGraph(),
  past: [],
  future: [],
  cfg: { ...DEFAULT_PROPAGATION },
  selectedId: null,
  mode: 'sandbox',
  datasourceMode: 'random',
  scenarioName: '',
  traces: {},
  activeEdgeIds: [],
  highlightNodeIds: [],
  scenarios: loadScenarios(),
  categoryFilter: null,
  searchQuery: '',
  searchNonce: 0,
  zoomCommand: { delta: 0, nonce: 0 },

  setViewMode: (mode) => set({ viewMode: mode, selectedId: null, activeEdgeIds: [], highlightNodeIds: [] }),
  setNodeChange: (id, changePercent) => {
    const state = get();
    const node = state.graph.nodes[id];
    if (!node) return;
    const delta = changePercent - node.changePercent;
    const past = [...state.past, cloneGraph(state.graph)].slice(-HISTORY_LIMIT);
    const { graph, result } = applyPropagation(state.graph, [{ id, delta }], state.cfg);
    set({
      past,
      future: [],
      graph,
      traces: result.traces,
      activeEdgeIds: [...new Set(Object.values(result.traces).flat().map((t) => t.edgeId!).filter(Boolean))],
      highlightNodeIds: Object.keys(result.deltas),
    });
  },

  applyAIImpacts: ({ newNodes, newEdges, triggers }) => {
    const state = get();
    const base = cloneGraph(state.graph);
    // 1) 加入新增节点/边
    for (const n of newNodes) {
      if (!base.nodes[n.id]) base.nodes[n.id] = { ...n };
    }
    const existingEdgeIds = new Set(base.edges.map((e) => e.id));
    for (const e of newEdges) {
      if (!existingEdgeIds.has(e.id)) base.edges.push({ ...e });
    }
    // 2) 在新图基础上做批量传导
    const validTriggers = triggers.filter((t) => !!base.nodes[t.id]);
    const result = propagateBatch(base, validTriggers, state.cfg);
    for (const [id, d] of Object.entries(result.deltas)) {
      if (base.nodes[id]) {
        base.nodes[id].changePercent = +(base.nodes[id].changePercent + d).toFixed(2);
      }
    }
    const past = [...state.past, cloneGraph(state.graph)].slice(-HISTORY_LIMIT);
    set({
      past,
      future: [],
      graph: base,
      traces: result.traces,
      activeEdgeIds: [...new Set(Object.values(result.traces).flat().map((t) => t.edgeId!).filter(Boolean))],
      highlightNodeIds: Object.keys(result.deltas),
    });
  },

  replayChange: ({ addedNodes, addedEdges, modifiedNodes }) => {
    const state = get();
    const base = cloneGraph(state.graph);
    let restoredNodes = 0;
    let restoredEdges = 0;

    // 1) 补齐新增节点（去重：已存在则跳过）
    for (const n of addedNodes || []) {
      if (!n || !n.id) continue;
      if (!base.nodes[n.id]) { base.nodes[n.id] = { ...n }; restoredNodes++; }
    }
    // 2) 补齐新增边（按 id 去重）
    const edgeIds = new Set(base.edges.map((e) => e.id));
    for (const e of addedEdges || []) {
      if (!e || !e.id) continue;
      if (!edgeIds.has(e.id)) { base.edges.push({ ...e }); edgeIds.add(e.id); restoredEdges++; }
    }
    // 3) 恢复被修改节点的涨跌幅到 after（以当前值为基准算增量，避免重复叠加）
    const triggers: Array<{ id: string; delta: number }> = [];
    let restoredChanges = 0;
    for (const m of modifiedNodes || []) {
      const node = base.nodes[m.id];
      if (!node) continue;
      const delta = +(m.after - node.changePercent).toFixed(2);
      if (Math.abs(delta) > 0.001) { triggers.push({ id: m.id, delta }); restoredChanges++; }
      else node.changePercent = m.after;
    }

    // 4) 传导 + 一次性撤销栈
    let traces: GraphStore['traces'] = {};
    let activeEdgeIds: string[] = [];
    let highlightNodeIds: string[] = [];
    if (triggers.length > 0) {
      const result = propagateBatch(base, triggers, state.cfg);
      for (const [id, d] of Object.entries(result.deltas)) {
        if (base.nodes[id]) base.nodes[id].changePercent = +(base.nodes[id].changePercent + d).toFixed(2);
      }
      traces = result.traces;
      activeEdgeIds = [...new Set(Object.values(result.traces).flat().map((t) => t.edgeId!).filter(Boolean))];
      highlightNodeIds = Object.keys(result.deltas);
    } else {
      highlightNodeIds = (modifiedNodes || []).map((m) => m.id).filter((id) => !!base.nodes[id]);
    }

    set({
      past: [...state.past, cloneGraph(state.graph)].slice(-HISTORY_LIMIT),
      future: [],
      graph: base,
      traces,
      activeEdgeIds,
      highlightNodeIds,
    });
    return { restoredNodes, restoredEdges, restoredChanges };
  },

  applyQuotes: (quotes) => {
    const state = get();
    // 模拟模式直接覆盖涨跌幅（数据源即全图状态），不触发联动传导，也不入撤销栈
    const next = cloneGraph(state.graph);
    for (const [id, v] of Object.entries(quotes)) {
      if (next.nodes[id]) next.nodes[id].changePercent = v;
    }
    set({ graph: next });
  },

  applyScenarioBaseline: (baseline) => {
    const state = get();
    const next = cloneGraph(state.graph);
    const triggers: Array<{ id: string; delta: number }> = [];
    for (const [id, v] of Object.entries(baseline)) {
      if (!next.nodes[id]) continue;
      triggers.push({ id, delta: v - next.nodes[id].changePercent });
    }
    const past = [...state.past, cloneGraph(state.graph)].slice(-HISTORY_LIMIT);
    const { graph, result } = applyPropagation(state.graph, triggers, state.cfg);
    set({
      past,
      future: [],
      graph,
      traces: result.traces,
      activeEdgeIds: [...new Set(Object.values(result.traces).flat().map((t) => t.edgeId!).filter(Boolean))],
      highlightNodeIds: Object.keys(result.deltas),
    });
  },

  setCfg: (patch) => set((s) => ({ cfg: { ...s.cfg, ...patch } })),
  selectNode: (id) => set({ selectedId: id }),
  setMode: (mode) => set({ mode }),
  setDatasourceMode: (mode) => set({ datasourceMode: mode }),
  setScenarioName: (name) => set({ scenarioName: name }),
  setCategoryFilter: (cat) => set({ categoryFilter: cat }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  submitSearch: (q) => set((s) => ({ searchQuery: q, searchNonce: s.searchNonce + 1 })),
  requestZoom: (delta) => set((s) => ({ zoomCommand: { delta, nonce: s.zoomCommand.nonce + 1 } })),
  clearHighlight: () => set({ activeEdgeIds: [], highlightNodeIds: [] }),

  undo: () => {
    const s = get();
    if (s.past.length === 0) return;
    const prev = s.past[s.past.length - 1];
    set({
      graph: cloneGraph(prev),
      past: s.past.slice(0, -1),
      future: [cloneGraph(s.graph), ...s.future].slice(0, HISTORY_LIMIT),
      traces: {},
      activeEdgeIds: [],
      highlightNodeIds: [],
    });
  },

  redo: () => {
    const s = get();
    if (s.future.length === 0) return;
    const next = s.future[0];
    set({
      graph: cloneGraph(next),
      past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT),
      future: s.future.slice(1),
      traces: {},
      activeEdgeIds: [],
      highlightNodeIds: [],
    });
  },

  reset: () => {
    const s = get();
    set({
      past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT),
      future: [],
      graph: createDefaultGraph(),
      selectedId: null,
      traces: {},
      activeEdgeIds: [],
      highlightNodeIds: [],
      scenarioName: '',
    });
  },

  addNode: (node) => {
    const s = get();
    if (s.graph.nodes[node.id]) return;
    const next = cloneGraph(s.graph);
    next.nodes[node.id] = { ...node };
    set({ past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT), future: [], graph: next });
  },

  deleteNode: (id) => {
    const s = get();
    const node = s.graph.nodes[id];
    if (!node || node.isBuiltin) return; // 内置节点不可删除
    const next = cloneGraph(s.graph);
    delete next.nodes[id];
    next.edges = next.edges.filter((e) => e.source !== id && e.target !== id);
    set({
      past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT),
      future: [],
      graph: next,
      selectedId: s.selectedId === id ? null : s.selectedId,
    });
  },

  toggleNodeHidden: (id) => {
    const s = get();
    const next = cloneGraph(s.graph);
    if (next.nodes[id]) next.nodes[id].hidden = !next.nodes[id].hidden;
    set({ past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT), future: [], graph: next });
  },

  addEdge: (edge) => {
    const s = get();
    const next = cloneGraph(s.graph);
    next.edges.push({ ...edge });
    set({ past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT), future: [], graph: next });
  },

  deleteEdge: (id) => {
    const s = get();
    const next = cloneGraph(s.graph);
    next.edges = next.edges.filter((e) => e.id !== id);
    set({ past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT), future: [], graph: next });
  },

  updateEdge: (id, patch) => {
    const s = get();
    const next = cloneGraph(s.graph);
    next.edges = next.edges.map((e) => (e.id === id ? { ...e, ...patch } : e));
    set({ past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT), future: [], graph: next });
  },

  saveScenario: (name) => {
    const s = get();
    const scenario: Scenario = {
      name,
      savedAt: Date.now(),
      graph: cloneGraph(s.graph),
    };
    const list = [...s.scenarios.filter((x) => x.name !== name), scenario];
    persistScenarios(list);
    set({ scenarios: list, scenarioName: name });
  },

  loadScenario: (name) => {
    const s = get();
    const scenario = s.scenarios.find((x) => x.name === name);
    if (!scenario) return;
    set({
      past: [...s.past, cloneGraph(s.graph)].slice(-HISTORY_LIMIT),
      future: [],
      graph: cloneGraph(scenario.graph),
      scenarioName: name,
      selectedId: null,
      traces: {},
      activeEdgeIds: [],
      highlightNodeIds: [],
    });
  },

  deleteScenario: (name) => {
    const list = get().scenarios.filter((x) => x.name !== name);
    persistScenarios(list);
    set({ scenarios: list });
  },
}));
