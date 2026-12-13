import { describe, it, expect } from 'vitest';
import { resolveEdgeWeight, applyWeightMode, injectWeightData } from '../engine/weight';
import type { MarketEdge } from '../types';

const edge = (over: Partial<MarketEdge> = {}): MarketEdge => ({
  id: 'e1', source: 'a', target: 'b', weight: 0.5, origin: 'rule', ...over,
});

describe('V3-T6/T7 权重解析', () => {
  it('规则模式取 weightRule（无则取 weight），与 V2 一致', () => {
    expect(resolveEdgeWeight(edge({ weight: 0.7, weightRule: 0.4 }), { mode: 'rule', alpha: 0.6 })).toBe(0.4);
    expect(resolveEdgeWeight(edge({ weight: 0.7 }), { mode: 'rule', alpha: 0.6 })).toBe(0.7);
  });

  it('数据模式取 weightData，无数据权重则为 0', () => {
    expect(resolveEdgeWeight(edge({ weightData: -0.8 }), { mode: 'data', alpha: 0.6 })).toBe(-0.8);
    expect(resolveEdgeWeight(edge(), { mode: 'data', alpha: 0.6 })).toBe(0);
  });

  it('混合模式 α 加权，钳制 α 到 0~1', () => {
    const e = edge({ weightRule: 0.8, weightData: 0.2 });
    expect(resolveEdgeWeight(e, { mode: 'mixed', alpha: 0.6 })).toBeCloseTo(0.56, 3);
    expect(resolveEdgeWeight(e, { mode: 'mixed', alpha: 1 })).toBeCloseTo(0.8, 3);
    expect(resolveEdgeWeight(e, { mode: 'mixed', alpha: 0 })).toBeCloseTo(0.2, 3);
    expect(resolveEdgeWeight(e, { mode: 'mixed', alpha: 2 })).toBeCloseTo(0.8, 3);
  });

  it('applyWeightMode 不改原数组，按模式重算生效权重', () => {
    const edges = [edge({ weight: 0.7, weightRule: 0.6, weightData: 0.1 })];
    const next = applyWeightMode(edges, { mode: 'mixed', alpha: 0.5 });
    expect(next[0].weight).toBeCloseTo(0.35, 3);
    expect(edges[0].weight).toBe(0.7); // 原对象未变
  });
});

describe('V3-T6 数据权重注入', () => {
  it('命中现有边则写 weightData 并补 weightRule', () => {
    const edges = [edge({ weight: 0.5, origin: 'rule' })];
    const r = injectWeightData(edges, [{ nodeA: 'b', nodeB: 'a', r: -0.9 }]); // 反向键也应命中
    expect(r.injected).toBe(1);
    expect(r.created).toBe(0);
    expect(r.edges[0].weightData).toBe(-0.9);
    expect(r.edges[0].weightRule).toBe(0.5);
  });

  it('无对应边的节点对新建 data 边', () => {
    const r = injectWeightData([], [{ nodeA: 'x', nodeB: 'y', r: 0.85 }]);
    expect(r.created).toBe(1);
    expect(r.edges[0].origin).toBe('data');
    expect(r.edges[0].weightData).toBe(0.85);
    expect(r.edges[0].weightRule).toBe(0);
  });
});
