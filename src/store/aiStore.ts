/**
 * AI 分析状态（独立于 graphStore，避免污染图状态与撤销栈）。
 * 管理：输入、加载态、分析结果、逐条修正、面板显隐、变更记录/日志缓存。
 */
import { create } from 'zustand';
import type { AIAnalysisResult, Impact, ImpactDirection, ImpactMagnitude } from '../ai/types';
import * as api from '../ai/client';

export interface AIState {
  /** 输入面板展开 */
  inputOpen: boolean;
  inputType: 'text' | 'url';
  inputText: string;
  loading: boolean;
  error: string | null;
  errorCode: string | null;   // V4：业务错误码（QUOTA_EXCEEDED → 引导会员页）
  /** 原始分析结果 */
  rawResult: AIAnalysisResult | null;
  /** 用户逐条修正后的结果（与 rawResult 同构，impacts 可增删标记） */
  revisedResult: AIAnalysisResult | null;
  /** 每条 impact 是否被忽略（按 entity 索引） */
  ignored: Record<string, boolean>;
  /** AI 建议新增板块是否纳入应用（按 name 索引，默认 true） */
  nodeIncluded: Record<string, boolean>;
  /** 结果面板展开 */
  resultOpen: boolean;
  /** 最近一次分析的元信息 */
  meta: { provider: string; durationMs: number } | null;
  /** 应用后的变更记录 id */
  lastChangeId: number | null;
  /** 数据管理面板展开 */
  managerOpen: boolean;
  changes: api.ChangeRecord[];
  logs: api.LogRecord[];

  setInputOpen: (v: boolean) => void;
  setInputType: (t: 'text' | 'url') => void;
  setInputText: (t: string) => void;
  runAnalyze: () => Promise<void>;
  /** 修改某条 impact 的方向/强度 */
  updateImpact: (index: number, patch: Partial<Pick<Impact, 'direction' | 'magnitude'>>) => void;
  toggleIgnore: (entity: string) => void;
  toggleNodeInclude: (name: string) => void;
  closeResult: () => void;
  resetAnalysis: () => void;
  setManagerOpen: (v: boolean) => void;
  refreshChanges: () => Promise<void>;
  refreshLogs: () => Promise<void>;
  setLastChangeId: (id: number | null) => void;
}

export const useAIStore = create<AIState>((set, get) => ({
  inputOpen: false,
  inputType: 'text',
  inputText: '',
  loading: false,
  error: null,
  errorCode: null,
  rawResult: null,
  revisedResult: null,
  ignored: {},
  nodeIncluded: {},
  resultOpen: false,
  meta: null,
  lastChangeId: null,
  managerOpen: false,
  changes: [],
  logs: [],

  setInputOpen: (v) => set({ inputOpen: v }),
  setInputType: (t) => set({ inputType: t }),
  setInputText: (t) => set({ inputText: t }),

  runAnalyze: async () => {
    const { inputType, inputText } = get();
    if (!inputText.trim()) {
      set({ error: '请输入新闻文本或 URL', errorCode: null });
      return;
    }
    set({ loading: true, error: null, errorCode: null });
    try {
      const res = await api.analyze({ type: inputType, content: inputText.trim() });
      const raw: AIAnalysisResult = { summary: res.summary, impacts: res.impacts, newNodes: res.newNodes };
      set({
        loading: false,
        rawResult: raw,
        revisedResult: { summary: raw.summary, impacts: raw.impacts.map((i) => ({ ...i })), newNodes: [...raw.newNodes] },
        ignored: {},
        nodeIncluded: {},
        resultOpen: true,
        inputOpen: false,
        meta: res._meta || null,
      });
      // 上报分析日志（未应用）
      api.postLog({ inputType, inputContent: inputText.trim(), rawResult: raw, revisedResult: raw, applied: false, model: res._meta?.provider, durationMs: res._meta?.durationMs }).catch(() => {});
    } catch (err) {
      const e = err as Error & { code?: string };
      set({ loading: false, error: e.message, errorCode: e.code ?? null });
    }
  },

  updateImpact: (index, patch) => {
    const revised = get().revisedResult;
    if (!revised?.impacts[index]) return;
    const impacts = revised.impacts.map((i, idx) => (idx === index ? { ...i, ...patch } : i));
    set({ revisedResult: { ...revised, impacts } });
  },

  toggleIgnore: (entity) => {
    set((s) => ({ ignored: { ...s.ignored, [entity]: !s.ignored[entity] } }));
  },

  toggleNodeInclude: (name) => {
    set((s) => ({ nodeIncluded: { ...s.nodeIncluded, [name]: s.nodeIncluded[name] === false ? true : false } }));
  },

  closeResult: () => set({ resultOpen: false }),

  resetAnalysis: () => set({ rawResult: null, revisedResult: null, ignored: {}, nodeIncluded: {}, resultOpen: false, meta: null, error: null, errorCode: null }),

  setManagerOpen: (v) => set({ managerOpen: v }),

  refreshChanges: async () => {
    try {
      const res = await api.getChanges();
      set({ changes: res.changes });
    } catch { /* 后端不可用静默 */ }
  },

  refreshLogs: async () => {
    try {
      const res = await api.getLogs();
      set({ logs: res.logs });
    } catch { /* 静默 */ }
  },

  setLastChangeId: (id) => set({ lastChangeId: id }),
}));
