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

  // 操作
  setViewMode: (mode: ViewMode) => void;
  setNodeChange: (id: string, changePercent: number) => void;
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
