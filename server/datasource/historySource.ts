/**
 * 历史日线行情拉取（V3-T4）。
 *
 * 数据源：新浪财经 K 线接口（实测 A 股指数可用，返回 250 交易日结构化 JSON）。
 * 覆盖：ashare / csi300 / gem（映射到 sh000001 / sh000300 / sz399006）。
 * 其他板块（港股/美股/期货/外汇/加密/宏观）该接口不支持，留空降级——相关性矩阵只基于
 * 有真实历史数据的板块对计算，避免用假数据污染权重。
 *
 * 节点 -> K线 symbol（与实时 symbolMap 独立，因历史接口 symbol 格式不同）
 */
import { ensureProxyCA } from './proxyCA';
import type { HistoryBar } from '../engine/correlation';

ensureProxyCA();

const KLINE_URL = 'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData';

/** 有历史 K 线数据的节点映射 */
export const HISTORY_SYMBOL_MAP: Record<string, string> = {
  ashare: 'sh000001',
  csi300: 'sh000300',
  gem: 'sz399006',
};

export function historyNodes(): string[] {
  return Object.keys(HISTORY_SYMBOL_MAP);
}

interface RawBar {
  day: string;
  close: string;
}

/** 拉取单节点日线历史（datalen 默认 250 交易日） */
export async function fetchHistory(nodeId: string, days = 250): Promise<HistoryBar[]> {
  const symbol = HISTORY_SYMBOL_MAP[nodeId];
  if (!symbol) return [];
  const url = `${KLINE_URL}?symbol=${symbol}&scale=240&ma=no&datalen=${days}`;
  const res = await fetch(url, {
    headers: { Referer: 'https://finance.sina.com.cn', 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`history ${nodeId} HTTP ${res.status}`);
  const data = (await res.json()) as RawBar[] | null;
  if (!Array.isArray(data)) return [];
  return data
    .filter((b) => b.day && Number.isFinite(Number(b.close)))
    .map((b) => ({ date: b.day, close: Number(b.close) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
