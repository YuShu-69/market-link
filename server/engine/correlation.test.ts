import { describe, it, expect } from 'vitest';
import { pearson, alignByDate, computeCorrelationMatrix, rToWeight, type HistoryBar } from './correlation';

describe('V3-T5 Pearson 相关系数', () => {
  it('完全正相关 = 1，完全负相关 = -1', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 5);
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1, 5);
  });

  it('常序列 / 样本不足返回 NaN', () => {
    expect(pearson([1, 1, 1], [2, 3, 4])).toBeNaN();
    expect(pearson([1], [2])).toBeNaN();
    expect(pearson([], [])).toBeNaN();
  });

  it('非线性但同向的数据相关系数为正', () => {
    const r = pearson([1, 2, 3, 4, 5], [1, 4, 9, 16, 25]);
    expect(r).toBeGreaterThan(0.9);
  });
});

describe('V3-T5 日期对齐', () => {
  it('只保留双方共有的日期，按 a 的顺序', () => {
    const a: HistoryBar[] = [
      { date: 'd1', close: 10 }, { date: 'd2', close: 11 }, { date: 'd3', close: 12 },
    ];
    const b: HistoryBar[] = [
      { date: 'd2', close: 20 }, { date: 'd3', close: 22 }, { date: 'd4', close: 25 },
    ];
    const r = alignByDate(a, b);
    expect(r.dates).toEqual(['d2', 'd3']);
    expect(r.aCloses).toEqual([11, 12]);
    expect(r.bCloses).toEqual([20, 22]);
  });
});

describe('V3-T5 相关性矩阵', () => {
  const mk = (closes: number[]): HistoryBar[] =>
    closes.map((c, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, close: c }));

  it('输出正负号正确、|r|<阈值被过滤', () => {
    const base = Array.from({ length: 30 }, (_, i) => 100 + i);
    const histories = {
      a: mk(base),
      b: mk(base.map((x) => x * 2)),           // 完全正相关
      c: mk(base.map((x) => -x + 200)),        // 完全负相关
      d: mk(base.map((x, i) => 100 + (i % 2) * 7)), // 弱/无关联
    };
    const pairs = computeCorrelationMatrix(histories, 60, 0.3);
    const ab = pairs.find((p) => (p.nodeA === 'a' && p.nodeB === 'b'));
    const ac = pairs.find((p) => (p.nodeA === 'a' && p.nodeB === 'c'));
    expect(ab?.r).toBeGreaterThan(0.9);
    expect(ac?.r).toBeLessThan(-0.9);
    expect(pairs.some((p) => p.nodeA === 'a' && p.nodeB === 'd')).toBe(false);
  });

  it('样本不足(对齐后<10)跳过', () => {
    const pairs = computeCorrelationMatrix({ a: mk([1, 2, 3]), b: mk([1, 2, 3]) }, 60, 0.3);
    expect(pairs).toHaveLength(0);
  });

  it('权重映射保留符号，压缩模式绝对值≤1', () => {
    expect(rToWeight(-0.8)).toBe(-0.8);
    expect(rToWeight(0.5, true)).toBeCloseTo(Math.sqrt(0.5), 3);
    expect(rToWeight(-0.9, true)).toBeCloseTo(-Math.sqrt(0.9), 3);
  });
});
