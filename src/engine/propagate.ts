import type {
  GraphState,
  MarketEdge,
  PropagationConfig,
  PropagationResult,
  TraceStep,
} from '../types';

/**
 * 联动传导引擎（PRD 4.3 / 架构第 5 章）
 *
 * 传导模型：Δs(child) += Δs(parent) × w × α
 * - BFS 多级传播，深度上限 maxDepth
 * - 环路保护：maxDepth + maxIterations 双重限制
 * - 多父节点影响叠加求和
 * - 触发方向限定：triggerDirection 与父节点增量方向不符时跳过
 * - 可解释性：同步维护溯源链 traces（每个节点受哪些父节点、经哪条边贡献了多少）
 */

/** 判断父节点增量是否满足边的触发方向限定 */
function directionMatches(edge: MarketEdge, parentDelta: number): boolean {
  switch (edge.triggerDirection) {
    case 'up':   return parentDelta > 0;
    case 'down': return parentDelta < 0;
    case 'any':
    default:     return true;
  }
}

export function propagate(
  graph: GraphState,
  triggerId: string,
  triggerDelta: number,
  cfg: PropagationConfig,
): PropagationResult {
  const deltas: Record<string, number> = { [triggerId]: triggerDelta };
  const traces: Record<string, TraceStep[]> = { [triggerId]: [] };

  // 按 source 建邻接表，避免每跳全表扫描边
  const adjacency = new Map<string, MarketEdge[]>();
  for (const edge of graph.edges) {
    const list = adjacency.get(edge.source);
    if (list) list.push(edge);
    else adjacency.set(edge.source, [edge]);
  }

  let frontier: Array<{ id: string; depth: number; delta: number }> = [
    { id: triggerId, depth: 0, delta: triggerDelta },
  ];
  let iterations = 0;

  while (frontier.length > 0 && iterations < cfg.maxIterations) {
    const next: typeof frontier = [];
    for (const { id, depth, delta: parentDelta } of frontier) {
      if (depth >= cfg.maxDepth) continue;
      const outgoing = adjacency.get(id) ?? [];
      for (const edge of outgoing) {
        if (!directionMatches(edge, parentDelta)) continue;
        const childDelta = parentDelta * edge.weight * cfg.decay;
        if (childDelta === 0) continue;

        deltas[edge.target] = (deltas[edge.target] ?? 0) + childDelta;

        // 记录溯源：目标节点的一条入边贡献
        (traces[edge.target] ??= []).push({
          nodeId: edge.target,
          parentId: id,
          edgeId: edge.id,
          contribution: childDelta,
          depth: depth + 1,
        });

        next.push({ id: edge.target, depth: depth + 1, delta: childDelta });
      }
    }
    frontier = next;
    iterations++;
  }

  return { deltas, traces };
}

/**
 * 批量传导：一次设定多个节点的增量，逐个传播后叠加成全图增量。
 * 用于「多因子同时设定后一次性生效」模式（PRD 4.2）。
 */
export function propagateBatch(
  graph: GraphState,
  triggers: Array<{ id: string; delta: number }>,
  cfg: PropagationConfig,
): PropagationResult {
  const deltas: Record<string, number> = {};
  const traces: Record<string, TraceStep[]> = {};

  for (const { id, delta } of triggers) {
    const r = propagate(graph, id, delta, cfg);
    for (const [nid, d] of Object.entries(r.deltas)) {
      deltas[nid] = (deltas[nid] ?? 0) + d;
    }
    for (const [nid, steps] of Object.entries(r.traces)) {
      (traces[nid] ??= []).push(...steps);
    }
  }
  return { deltas, traces };
}
