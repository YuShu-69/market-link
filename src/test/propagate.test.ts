import { describe, it, expect } from 'vitest';
import { propagate, propagateBatch } from '../engine/propagate';
import type { GraphState, MarketEdge, MarketNode } from '../types';

const CFG = { decay: 0.8, maxDepth: 3, maxIterations: 10 };

function node(id: string): MarketNode {
  return { id, name: id, category: 'equity', region: 'intl', changePercent: 0, isBuiltin: true };
}
function edge(source: string, target: string, weight: number, dir?: 'up' | 'down'): MarketEdge {
  return {
    id: `${source}-${target}`, source, target, weight,
    ...(dir ? { triggerDirection: dir } : {}),
    origin: 'rule',
  };
}
function graph(ids: string[], edges: MarketEdge[]): GraphState {
  const nodes: Record<string, MarketNode> = {};
  ids.forEach((id) => (nodes[id] = node(id)));
  return { nodes, edges };
}

describe('联动引擎 propagate', () => {
  it('单因子传导：Δchild = Δparent × w × α', () => {
    const g = graph(['a', 'b'], [edge('a', 'b', 0.5)]);
    const { deltas } = propagate(g, 'a', 10, CFG);
    expect(deltas['a']).toBeCloseTo(10);
    expect(deltas['b']).toBeCloseTo(10 * 0.5 * 0.8); // 4
  });

  it('多级传导：A→B→C，深度内到达且逐层衰减', () => {
    const g = graph(['a', 'b', 'c'], [edge('a', 'b', 1), edge('b', 'c', 1)]);
    const { deltas } = propagate(g, 'a', 10, CFG);
    expect(deltas['b']).toBeCloseTo(8);
    expect(deltas['c']).toBeCloseTo(6.4);
  });

  it('深度上限：超过 maxDepth 的节点不被传导', () => {
    const g = graph(['a', 'b', 'c', 'd'], [
      edge('a', 'b', 1), edge('b', 'c', 1), edge('c', 'd', 1),
    ]);
    const { deltas } = propagate(g, 'a', 10, { ...CFG, maxDepth: 2 });
    expect(deltas['c']).toBeDefined();
    expect(deltas['d']).toBeUndefined();
  });

  it('反向权重：负权重产生反向增量', () => {
    const g = graph(['a', 'b'], [edge('a', 'b', -0.6)]);
    const { deltas } = propagate(g, 'a', 5, CFG);
    expect(deltas['b']).toBeCloseTo(5 * -0.6 * 0.8);
    expect(deltas['b']).toBeLessThan(0);
  });

  it('多父叠加：两个父节点影响求和', () => {
    const g = graph(['a', 'b', 'c'], [edge('a', 'c', 0.5), edge('b', 'c', 0.5)]);
    const r1 = propagate(g, 'a', 10, CFG);
    const r2 = propagate(g, 'b', 10, CFG);
    expect(r1.deltas['c'] + r2.deltas['c']).toBeCloseTo(8);
    const batch = propagateBatch(g, [{ id: 'a', delta: 10 }, { id: 'b', delta: 10 }], CFG);
    expect(batch.deltas['c']).toBeCloseTo(8);
  });

  it('触发方向限定：up 限定下父节点下跌不传导', () => {
    const g = graph(['a', 'b'], [edge('a', 'b', 0.5, 'up')]);
    const up = propagate(g, 'a', 5, CFG);
    const down = propagate(g, 'a', -5, CFG);
    expect(up.deltas['b']).toBeDefined();
    expect(down.deltas['b']).toBeUndefined();
  });

  it('环路保护：A↔B 成环时不失控、增量有限', () => {
    const g = graph(['a', 'b'], [edge('a', 'b', 0.9), edge('b', 'a', 0.9)]);
    const { deltas } = propagate(g, 'a', 10, CFG);
    for (const v of Object.values(deltas)) {
      expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(v)).toBeLessThan(100);
    }
  });

  it('溯源链：记录每个目标节点的入边贡献', () => {
    const g = graph(['a', 'b'], [edge('a', 'b', 0.5)]);
    const { traces } = propagate(g, 'a', 10, CFG);
    expect(traces['a']).toEqual([]);
    expect(traces['b']).toHaveLength(1);
    expect(traces['b'][0].parentId).toBe('a');
    expect(traces['b'][0].contribution).toBeCloseTo(4);
    expect(traces['b'][0].depth).toBe(1);
  });
});
