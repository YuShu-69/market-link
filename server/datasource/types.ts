/**
 * 后端行情源适配器类型（V3-T1）。
 * 每个源实现统一接口，输出原始 symbol -> 行情快照；QuoteService 聚合成 nodeId -> 涨跌幅。
 */

/** 单个 symbol 的行情快照 */
export interface Quote {
  symbol: string;
  /** 最新价 */
  price: number;
  /** 涨跌幅（百分比，正=涨负=跌）；部分源无直接字段时由 adapter 依据昨收计算 */
  changePercent: number;
  /** 数据时间戳（毫秒） */
  timestamp: number;
}

/** 源健康状态 */
export type SourceStatus = 'connected' | 'degraded' | 'disconnected';

export interface SourceHealth {
  id: string;
  status: SourceStatus;
  lastOkAt: number | null;
  lastError: string | null;
  consecutiveFailures: number;
}

/** 行情源适配器统一接口 */
export interface QuoteAdapter {
  id: string;
  name: string;
  /** 该源支持的 symbol 列表（来自 symbolMap 过滤） */
  symbols: string[];
  /** 拉取一批 symbol 的行情 */
  fetch(symbols: string[]): Promise<Quote[]>;
}

/** 节点 id -> 外部 symbol 的映射项 */
export interface SymbolMapping {
  nodeId: string;
  symbol: string;
  /** 数据源 adapter id */
  source: string;
}
