import { describe, it, expect } from 'vitest';
import { directionSign, impactToDelta, resolveIncludedNodes } from '../engine/applyAnalysis';
import { MAGNITUDE_TO_PERCENT, type AIAnalysisResult } from '../ai/types';

describe('resolveIncludedNodes 建议新增板块勾选过滤', () => {
  const revised: AIAnalysisResult = {
    summary: 'test',
    impacts: [],
    newNodes: [
      { name: '算力租赁', category: 'sector', region: 'cn' },
      { name: '稀土永磁', category: 'industrial_metal', region: 'cn' },
    ],
  };
  it('缺省全部纳入', () => {
    const r = resolveIncludedNodes(revised, undefined);
    expect(r.includedNodes.map((n) => n.name)).toEqual(['算力租赁', '稀土永磁']);
    expect(r.excludedNames.size).toBe(0);
  });
  it('未勾选者被排除并记录名称', () => {
    const r = resolveIncludedNodes(revised, { 算力租赁: false });
    expect(r.includedNodes.map((n) => n.name)).toEqual(['稀土永磁']);
    expect(r.excludedNames.has('算力租赁')).toBe(true);
  });
  it('全部取消时纳入为空', () => {
    const r = resolveIncludedNodes(revised, { 算力租赁: false, 稀土永磁: false });
    expect(r.includedNodes.length).toBe(0);
    expect(r.excludedNames.size).toBe(2);
  });
});

describe('applyAnalysis 方向/强度映射', () => {
  it('方向符号：up/down/neutral', () => {
    expect(directionSign('up')).toBe(1);
    expect(directionSign('down')).toBe(-1);
    expect(directionSign('neutral')).toBe(0);
  });

  it('强度映射：weak 0.5 / medium 2 / strong 5', () => {
    expect(MAGNITUDE_TO_PERCENT.weak).toBe(0.5);
    expect(MAGNITUDE_TO_PERCENT.medium).toBe(2);
    expect(MAGNITUDE_TO_PERCENT.strong).toBe(5);
  });

  it('方向与强度组合 → 涨跌幅增量', () => {
    expect(impactToDelta('up', 'strong')).toBe(5);
    expect(impactToDelta('down', 'medium')).toBe(-2);
    expect(impactToDelta('up', 'weak')).toBe(0.5);
    expect(impactToDelta('neutral', 'strong')).toBe(0); // 中性不产生增量
  });

  it('所有组合合法（有界）', () => {
    const dirs = ['up', 'down', 'neutral'] as const;
    const mags = ['weak', 'medium', 'strong'] as const;
    for (const d of dirs) {
      for (const m of mags) {
        const v = impactToDelta(d, m);
        expect(Number.isFinite(v)).toBe(true);
        expect(Math.abs(v)).toBeLessThanOrEqual(5);
      }
    }
  });
});
