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
import { applyWeightMode, injectWeightData } from '../engine/weight';

/** V4-T5：场景按用户分区存储，游客用 guest，登录用户用 u<id>（跨用户不可见） */
const SCENARIO_KEY_PREFIX = 'market-link:scenarios:';
const SCENARIO_LEGACY_KEY = 'market-link:scenarios'; // V3 存量全局场景，迁移给游客
const HISTORY_LIMIT = 50;

/** 当前场景归属分区（'guest' | 'u<id>'），由 AppRouter 依据登录态设置 */
let scenarioOwner = 'guest';

function scenarioKey(owner: string): string { return `${SCENARIO_KEY_PREFIX}${owner}`; }

/** 存量迁移：旧全局 key 的数据迁到 guest 分区（仅一次） */
function migrateLegacyScenarios(): void {
  try {
    if (localStorage.getItem(SCENARIO_LEGACY_KEY) && !localStorage.getItem(scenarioKey('guest'))) {
      const raw = localStorage.getItem(SCENARIO_LEGACY_KEY) || '[]';
      localStorage.setItem(scenarioKey('guest'), raw);
      localStorage.removeItem(SCENARIO_LEGACY_KEY);
    }
  } catch { /* ignore */ }
}

function cloneGraph(g: GraphState): GraphState {
  return {
    nodes: Object.fromEntries(Object.entries(g.nodes).map(([k, v]) => [k, { ...v }])),
    edges: g.edges.map((e) => ({ ...e })),
  };
}

function loadScenarios(owner: string = scenarioOwner): Scenario[] {
  try {
    const raw = localStorage.getItem(scenarioKey(owner));
    return raw ? (JSON.parse(raw) as Scenario[]) : [];
  } catch {
    return [];
  }
}

function persistScenarios(list: Scenario[], owner: string = scenarioOwner): void {
  try {
    localStorage.setItem(scenarioKey(owner), JSON.stringify(list));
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
  /** V3：权重来源模式与混合系数 */
  weightMode: import('../types').WeightMode;
  alpha: number;
  /** V3：数据权重是否已注入（避免重复注入） */
  weightDataReady: boolean;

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
  /** V3：切换权重模式（rule/data/mixed），重算边生效权重，不入撤销栈 */
  setWeightMode: (mode: import('../types').WeightMode) => void;
  /** V3：设置混合系数 α 并重算边权重 */
  setAlpha: (alpha: number) => void;
  /** V3：注入相关性数据权重到图（首次拉取后调用） */
  injectDataWeights: (pairs: Array<{ nodeA: string; nodeB: string; r: number }>) => void;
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
  /** V4-T5：切换场景归属分区（登录/登出时调用），重新加载对应用户的场景 */
  setScenarioOwner: (userId: number | null) => void;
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

// 模块加载时迁移 V3 存量场景到 guest 分区（只迁移一次）
migrateLegacyScenarios();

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
  weightMode: 'rule',
  alpha: 0.6,
  weightDataReady: false,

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

  setWeightMode: (mode) => set((s) => ({
    weightMode: mode,
    // 重算边生效权重；模式切换属视图配置，不入撤销栈
    graph: { ...s.graph, edges: applyWeightMode(s.graph.edges, { mode, alpha: s.alpha }) },
  })),

  setAlpha: (alpha) => set((s) => {
    const a = Math.max(0, Math.min(1, alpha));
    return {
      alpha: a,
      graph: { ...s.graph, edges: applyWeightMode(s.graph.edges, { mode: s.weightMode, alpha: a }) },
    };
  }),

  injectDataWeights: (pairs) => set((s) => {
    if (pairs.length === 0 || s.weightDataReady) return {};
    const { edges } = injectWeightData(s.graph.edges, pairs);
    // 注入后按当前模式重算生效权重
    const applied = applyWeightMode(edges, { mode: s.weightMode, alpha: s.alpha });
    return { graph: { ...s.graph, edges: applied }, weightDataReady: true };
  }),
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

  setScenarioOwner: (userId) => {
    const owner = userId ? `u${userId}` : 'guest';
    if (owner === scenarioOwner) return; // 同一分区不重载
    scenarioOwner = owner;
    set({ scenarios: loadScenarios(owner), scenarioName: '' });
  },
}));
