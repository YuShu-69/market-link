import type { TraceStep } from '../types';

/**
 * 递归展开溯源链，返回从触发根到当前节点的路径描述。
 * 关键：AI 新增边按 relatesTo 两两推断，极易成环；必须带 visited 防环 + 深度上限，
 * 否则点击处在环中的节点会无限递归导致栈溢出（页面卡死变黑）。
 */
export function buildTracePath(
  nodeId: string,
  traces: Record<string, TraceStep[]>,
  visited: Set<string> = new Set(),
  depth = 0,
  maxDepth = 8,
): string[] {
  if (depth >= maxDepth || visited.has(nodeId)) return [];
  const paths: string[] = [];
  const steps = traces[nodeId] ?? [];
  const nextVisited = new Set(visited).add(nodeId);
  for (const step of steps) {
    if (!step.parentId) continue;
    const upstream = buildTracePath(step.parentId, traces, nextVisited, depth + 1, maxDepth);
    const seg = `${step.parentId} --(w ${step.edgeId})--> ${nodeId}: ${step.contribution >= 0 ? '+' : ''}${step.contribution.toFixed(2)}%`;
    paths.push(...(upstream.length ? upstream.map((p) => `${p}  →  ${seg}`) : [seg]));
  }
  return paths.slice(0, 5); // 最多展示 5 条路径
}
