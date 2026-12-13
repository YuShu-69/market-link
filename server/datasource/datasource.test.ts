import { describe, it, expect } from 'vitest';
import { SYMBOL_MAP, mappingsBySource, symbolToNodeId, mappedNodeIds } from './symbolMap';
import { ensureProxyCA } from './proxyCA';
import type { Quote, QuoteAdapter } from './types';

describe('V3-T2 行情映射表', () => {
  it('主力节点都有映射且来源正确', () => {
    expect(SYMBOL_MAP.ashare).toEqual({ symbol: 's_sh000001', source: 'sina' });
    expect(SYMBOL_MAP.gold.source).toBe('sina');
    expect(SYMBOL_MAP.btc.source).toBe('coingecko');
    expect(SYMBOL_MAP.ust10y.source).toBe('fred');
  });

  it('无公开行情的抽象节点不映射', () => {
    expect(SYMBOL_MAP.fed).toBeUndefined();
    expect(SYMBOL_MAP.inflation).toBeUndefined();
    expect(SYMBOL_MAP.dxy).toBeUndefined(); // 新浪无稳定 dxy symbol，降级
  });

  it('按源分组与反查一致', () => {
    const sinaCount = mappingsBySource('sina').length;
    expect(sinaCount).toBeGreaterThan(10);
    const reverse = symbolToNodeId();
    expect(reverse['s_sh000001']).toBe('ashare');
    expect(reverse['hf_GC']).toBe('gold');
    expect(mappedNodeIds()).toContain('nasdaq');
  });
});

describe('V3-T1 适配器接口契约', () => {
  it('Quote 输出统一为 changePercent 百分比', () => {
    const q: Quote = { symbol: 'x', price: 100, changePercent: -1.25, timestamp: Date.now() };
    expect(q.changePercent).toBeLessThan(0);
  });

  it('适配器声明 symbols 与 id', () => {
    const fake: QuoteAdapter = {
      id: 'fake', name: 'Fake', symbols: ['a', 'b'],
      async fetch(symbols) { return symbols.map((s) => ({ symbol: s, price: 1, changePercent: 0, timestamp: 0 })); },
    };
    expect(fake.symbols).toHaveLength(2);
  });
});

describe('V3 代理CA自适应', () => {
  it('ensureProxyCA 可安全重复调用', () => {
    expect(() => { ensureProxyCA(); ensureProxyCA(); }).not.toThrow();
  });
});
