/**
 * 行情映射表（V3-T2）：节点 id ↔ 外部 symbol。
 *
 * 设计原则（架构方案 4.4）：不改节点结构，独立映射表最灵活。
 * 只有「有公开行情的板块」才映射；政策/宏观等抽象节点无直接行情，留空由前端显示 0/沿用基线。
 *
 * 数据源：
 * - sina：新浪财经（股票指数/外盘期货/外汇）——沙箱实测可用，主力源
 * - coingecko：加密货币（免费无 key）——代码就绪，网络受限时优雅降级
 * - fred：美债收益率（需免费 API key）——可配置留空，无 key 时降级
 */
import type { SymbolMapping } from './types';

/** 节点 id -> { symbol, source } */
export const SYMBOL_MAP: Record<string, { symbol: string; source: string }> = {
  // ---- 新浪：A股指数 ----
  ashare:   { symbol: 's_sh000001', source: 'sina' },
  csi300:   { symbol: 's_sh000300', source: 'sina' },
  gem:      { symbol: 's_sz399006', source: 'sina' },
  // 深证成指无对应内置节点，恒生另见下
  // ---- 新浪：港股 ----
  hk:       { symbol: 'rt_hkHSI', source: 'sina' },
  hktech:   { symbol: 'rt_hkHSTECH', source: 'sina' },
  // ---- 新浪：美股指数 ----
  sp500:    { symbol: 'gb_inx', source: 'sina' },
  nasdaq:   { symbol: 'gb_ixic', source: 'sina' },
  dow:      { symbol: 'gb_dji', source: 'sina' },
  // ---- 新浪：外盘期货（贵金属/原油）----
  gold:     { symbol: 'hf_GC', source: 'sina' },
  silver:   { symbol: 'hf_SI', source: 'sina' },
  oil:      { symbol: 'hf_CL', source: 'sina' },
  brent:    { symbol: 'hf_OIL', source: 'sina' },
  // ---- 新浪：外汇 ----
  // dxy（美元指数）新浪无稳定公开 symbol，留空降级（前端沿用基线/0）
  cny:      { symbol: 'fx_susdcny', source: 'sina' },
  eur:      { symbol: 'fx_seurusd', source: 'sina' },
  jpy:      { symbol: 'fx_susdjpy', source: 'sina' },
  // ---- CoinGecko：加密 ----
  btc:      { symbol: 'bitcoin', source: 'coingecko' },
  eth:      { symbol: 'ethereum', source: 'coingecko' },
  // ---- FRED：美债收益率（需 key，无 key 降级）----
  ust10y:   { symbol: 'DGS10', source: 'fred' },
  ust2y:    { symbol: 'DGS2', source: 'fred' },
};

/** 按数据源分组的映射项 */
export function mappingsBySource(sourceId: string): SymbolMapping[] {
  return Object.entries(SYMBOL_MAP)
    .filter(([, m]) => m.source === sourceId)
    .map(([nodeId, m]) => ({ nodeId, symbol: m.symbol, source: m.source }));
}

/** 节点 id -> changePercent 映射：symbol 结果 nodeId 化 */
export function symbolToNodeId(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [nodeId, m] of Object.entries(SYMBOL_MAP)) map[m.symbol] = nodeId;
  return map;
}

/** 有行情映射的节点 id 列表 */
export function mappedNodeIds(): string[] {
  return Object.keys(SYMBOL_MAP);
}
