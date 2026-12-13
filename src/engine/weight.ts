/**
 * 动态权重解析（V3-T6/T7，纯函数）。
 *
 * 引擎 propagate 始终读取 edge.weight（不变），但按当前模式把「基础权重」映射到 edge.weight：
 * - 规则模式 rule：weight = weightRule ?? weight（与 V2 行为一致）
 * - 数据模式 data：weight = weightData ?? 0（无相关性数据的边权重为 0，不传导）
 * - 混合模式 mixed：weight = α×weightRule + (1−α)×weightData，默认 α=0.6
 *
 * 关键：不改 BFS/衰减/深度/环路/溯源逻辑，只提供权重解析；
 * 数据边 origin='data'，规则边 origin='rule'，不混写。
 */
import type { MarketEdge, WeightMode } from '../types';

export interface WeightConfig {
  mode: WeightMode;
  /** 混合模式中专家规则的占比，0~1，默认 0.6 */
  alpha: number;
}

export const DEFAULT_WEIGHT_CONFIG: WeightConfig = { mode: 'rule', alpha: 0.6 };
export const DEFAULT_ALPHA = 0.6;

/** 解析单边在当前模式下的生效权重 */
export function resolveEdgeWeight(edge: MarketEdge, cfg: WeightConfig): number {
  const rule = edge.weightRule ?? edge.weight;
  const data = edge.weightData ?? 0;
  switch (cfg.mode) {
    case 'data':
      return data;
    case 'mixed': {
      const a = Math.max(0, Math.min(1, cfg.alpha));
      return +(a * rule + (1 - a) * data).toFixed(4);
    }
    case 'rule':
    default:
      return rule;
  }
}

/** 把权重配置应用到整张图：生成新边数组（weight 更新为解析值），不改原图 */
export function applyWeightMode(
  edges: MarketEdge[],
  cfg: WeightConfig,
): MarketEdge[] {
  return edges.map((e) => ({ ...e, weight: resolveEdgeWeight(e, cfg) }));
}

/** 将相关性矩阵（r）注入到对应节点对的边：写入 weightData；无对应边的节点对新建 data 边 */
export function injectWeightData(
  edges: MarketEdge[],
  pairs: Array<{ nodeA: string; nodeB: string; r: number }>,
): { edges: MarketEdge[]; injected: number; created: number } {
  const next = edges.map((e) => ({ ...e }));
  const index = new Map<string, MarketEdge>();
  for (const e of next) index.set(pairKey(e.source, e.target), e);
  let injected = 0, created = 0;
  for (const p of pairs) {
    const key = pairKey(p.nodeA, p.nodeB);
    const existing = index.get(key) ?? index.get(pairKey(p.nodeB, p.nodeA));
    if (existing) {
      existing.weightData = p.r;
      if (existing.weightRule === undefined) existing.weightRule = existing.weight;
      injected++;
    } else {
      // 无规则边的数据关联：新建双向可见的一条 data 边（A→B），方向由相关性符号体现
      const edge: MarketEdge = {
        id: `data-${p.nodeA}-${p.nodeB}`,
        source: p.nodeA,
        target: p.nodeB,
        weight: p.r,
        weightRule: 0,
        weightData: p.r,
        origin: 'data',
      };
      next.push(edge);
      index.set(key, edge);
      created++;
    }
  }
  return { edges: next, injected, created };
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
