/**
 * 应用 AI 分析结果到脑图（V2-T7 + T8 + T9 编排）。
 * 流程：
 * 1) 过滤被忽略项
 * 2) autoApplyImpacts：匹配/补节点/补边
 * 3) 方向+强度 → 涨跌幅增量（weak 0.5 / medium 2 / strong 5）
 * 4) 调用 graphStore.applyAIImpacts 一次性落图 + 触发联动（可撤销）
 * 5) 后端持久化变更记录 + 上报分析日志
 */
import { useGraphStore } from '../store/graphStore';
import { useAIStore } from '../store/aiStore';
import { autoApplyImpacts } from './autoNode';
import { MAGNITUDE_TO_PERCENT, type AIAnalysisResult, type ImpactDirection } from '../ai/types';
import { saveChange, postLog, rollbackChange, type ChangeRecord } from '../ai/client';
import type { MarketNode, MarketEdge } from '../types';

export interface ApplyPayload {
  raw: AIAnalysisResult;
  revised: AIAnalysisResult;
  ignored: Record<string, boolean>;
  /** AI 建议新增板块的勾选状态（按 name 索引，缺省视为选中） */
  nodeIncluded?: Record<string, boolean>;
}

/** 计算建议新增板块的最终纳入集合，并把重复/未勾选者对应的 impact 一并排除 */
export function resolveIncludedNodes(
  revised: AIAnalysisResult,
  nodeIncluded: Record<string, boolean> | undefined,
): { includedNodes: typeof revised.newNodes; excludedNames: Set<string> } {
  const excludedNames = new Set<string>();
  const includedNodes = revised.newNodes.filter((n) => {
    const selected = nodeIncluded?.[n.name] !== false;
    if (!selected) excludedNames.add(n.name);
    return selected;
  });
  return { includedNodes, excludedNames };
}

export interface ApplyOutcome {
  addedNodes: MarketNode[];
  addedEdges: MarketEdge[];
  changeId: number | null;
  appliedCount: number;
}

/** 方向 → 涨跌幅符号 */
export function directionSign(d: ImpactDirection): number {
  if (d === 'up') return 1;
  if (d === 'down') return -1;
  return 0;
}

/** 方向 + 强度 → 涨跌幅增量（供测试与 UI 复用） */
export function impactToDelta(direction: ImpactDirection, magnitude: keyof typeof MAGNITUDE_TO_PERCENT): number {
  return +(directionSign(direction) * MAGNITUDE_TO_PERCENT[magnitude]).toFixed(2);
}

/** 应用分析结果（主入口） */
export async function applyAnalysis(payload: ApplyPayload): Promise<ApplyOutcome> {
  const { revised, ignored, nodeIncluded } = payload;
  const state = useGraphStore.getState();
  const graphSnapshot = state.graph;

  // 建议新增板块：仅纳入用户勾选者；未勾选者的同名 impact 也一并排除，避免残留建点
  const { includedNodes, excludedNames } = resolveIncludedNodes(revised, nodeIncluded);
  const activeImpacts = revised.impacts.filter(
    (i) => !ignored[i.entity] && !excludedNames.has(i.entity),
  );
  if (activeImpacts.length === 0) {
    return { addedNodes: [], addedEdges: [], changeId: null, appliedCount: 0 };
  }

  const effectiveResult: AIAnalysisResult = { ...revised, impacts: activeImpacts, newNodes: includedNodes };

  // 匹配/补节点/补边（纯计算）
  const { matched, created, newEdges } = autoApplyImpacts(graphSnapshot, effectiveResult);

  // 记录被修改节点的 before 值（用于变更快照）
  const beforeMap: Record<string, number> = {};
  for (const { nodeId } of matched) beforeMap[nodeId] = graphSnapshot.nodes[nodeId].changePercent;

  // 触发器：方向 × 强度 → 涨跌幅增量
  const triggers: Array<{ id: string; delta: number }> = [];
  for (const { nodeId, impact } of matched) {
    const delta = impactToDelta(impact.direction, impact.magnitude);
    if (delta !== 0) triggers.push({ id: nodeId, delta });
  }
  for (const { node, impact } of created) {
    const delta = impactToDelta(impact.direction, impact.magnitude);
    if (delta !== 0) triggers.push({ id: node.id, delta });
  }

  // 一次性落图 + 联动（一次撤销）
  state.applyAIImpacts({
    newNodes: created.map((c) => c.node),
    newEdges,
    triggers,
  });

  // 后端持久化 + 日志（失败不影响已落图结果）
  let changeId: number | null = null;
  try {
    const addedNodes = created.map((c) => c.node);
    const modifiedNodes = Object.entries(beforeMap).map(([id, before]) => ({
      id, before, after: useGraphStore.getState().graph.nodes[id]?.changePercent ?? before,
    }));
    const saved = await saveChange({
      summary: revised.summary,
      source: 'ai',
      addedNodes,
      addedEdges: newEdges,
      modifiedNodes,
      analysis: payload.raw,
    });
    changeId = saved.change.id;
    useAIStore.getState().setLastChangeId(changeId);
    await postLog({
      inputType: useAIStore.getState().inputType,
      inputContent: useAIStore.getState().inputText.trim(),
      rawResult: payload.raw,
      revisedResult: revised,
      applied: true,
      changeId,
      model: useAIStore.getState().meta?.provider,
      durationMs: useAIStore.getState().meta?.durationMs,
    });
  } catch (err) {
    console.warn('[applyAnalysis] 后端持久化失败（图已应用）:', err instanceof Error ? err.message : err);
  }

  return {
    addedNodes: created.map((c) => c.node),
    addedEdges: newEdges,
    changeId,
    appliedCount: activeImpacts.length,
  };
}

/**
 * 回撤某次 AI 应用：后端删除该记录及其之后的记录。
 * 前端图状态恢复优先用撤销栈（undo），跨会话场景由用户加载场景/重置后重载剩余变更。
 */
export async function rollbackAnalysis(changeId: number): Promise<{ ok: boolean; remaining: ChangeRecord[] }> {
  const res = await rollbackChange(changeId);
  return { ok: res.ok, remaining: res.remaining };
}
