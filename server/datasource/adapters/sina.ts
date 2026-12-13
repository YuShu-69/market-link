/**
 * 新浪财经行情适配器（V3-T1，主力源）。
 *
 * 实测格式（GBK 编码，需 TextDecoder 解码）：
 * - s_sh000001（A股指数）："名称,现价,涨跌额,涨跌幅%,成交量,成交额" → 涨跌幅 index 3
 * - gb_dji（美股）："名称,现价,涨跌幅%,时间,涨跌额,..." → 涨跌幅 index 2
 * - rt_hkHSI（港股）："代码,名称,今开,昨收,最高,最低,现价,涨跌额,涨跌幅%,..." → 涨跌幅 index 8
 * - hf_GC（外盘期货）："现价,,买价,卖价,最高,最低,时间,昨收,开盘,..." → 由 (现价-昨收)/昨收 计算
 * - fx_susdcny（外汇）："时间,今开,昨收,现价,...,名称,涨跌额,涨跌幅%,..." → 涨跌幅 index 10
 *
 * 全部以「涨跌幅百分比」统一输出，正=涨负=跌。
 */
import type { Quote, QuoteAdapter } from '../types';

const SINA_LIST_URL = 'https://hq.sinajs.cn/list=';

/** 判断 symbol 类别 */
function kindOf(symbol: string): 'a-share' | 'us' | 'hk' | 'future' | 'fx' | 'unknown' {
  if (symbol.startsWith('s_')) return 'a-share';
  if (symbol.startsWith('gb_')) return 'us';
  if (symbol.startsWith('rt_hk')) return 'hk';
  if (symbol.startsWith('hf_')) return 'future';
  if (symbol.startsWith('fx_s')) return 'fx';
  return 'unknown';
}

/** 解析单行 hq_str_xxx="..." 中的涨跌幅 */
function parseChange(symbol: string, payload: string): number | null {
  const f = payload.split(',');
  const num = (s: string): number => {
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  };
  let pct: number;
  switch (kindOf(symbol)) {
    case 'a-share':
      // 名称,现价,涨跌额,涨跌幅,成交量,成交额
      pct = num(f[3]);
      break;
    case 'us':
      // 名称,现价,涨跌幅,时间,涨跌额,...
      pct = num(f[2]);
      break;
    case 'hk':
      // 代码,名称,今开,昨收,最高,最低,现价,涨跌额,涨跌幅,...
      pct = num(f[8]);
      break;
    case 'future': {
      // 现价,,买,卖,高,低,时间,昨收,开盘,...
      const price = num(f[0]);
      const prevClose = num(f[7]);
      if (!Number.isFinite(price) || !Number.isFinite(prevClose) || prevClose === 0) return null;
      pct = ((price - prevClose) / prevClose) * 100;
      break;
    }
    case 'fx': {
      // 时间,今开,昨收,现价,...,名称,涨跌额,涨跌幅,...
      // 实测 fx_susdcny index10=涨跌幅；部分源该位为 0，则退回 (现价-昨收)/昨收
      pct = num(f[10]);
      if (!Number.isFinite(pct) || pct === 0) {
        const price = num(f[3]);
        const prevClose = num(f[2]);
        if (!Number.isFinite(price) || !Number.isFinite(prevClose) || prevClose === 0) return null;
        pct = ((price - prevClose) / prevClose) * 100;
      }
      break;
    }
    default:
      return null;
  }
  return Number.isFinite(pct) ? +pct.toFixed(2) : null;
}

export class SinaAdapter implements QuoteAdapter {
  id = 'sina';
  name = '新浪财经';
  symbols: string[];

  constructor(symbols: string[]) {
    this.symbols = symbols;
  }

  async fetch(symbols: string[]): Promise<Quote[]> {
    if (symbols.length === 0) return [];
    const res = await fetch(SINA_LIST_URL + symbols.join(','), {
      headers: {
        Referer: 'https://finance.sina.com.cn',
        'User-Agent': 'Mozilla/5.0',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`sina HTTP ${res.status}`);
    // 新浪返回 GBK；Node 22 TextDecoder 支持 gbk
    const buf = await res.arrayBuffer();
    const text = new TextDecoder('gbk').decode(buf);
    const now = Date.now();
    const out: Quote[] = [];
    for (const line of text.split('\n')) {
      const m = line.match(/hq_str_([\w]+)="([^"]*)"/);
      if (!m) continue;
      const [, symbol, payload] = m;
      if (!payload.trim()) continue; // 空响应 = 该 symbol 不可用，跳过（优雅降级）
      const changePercent = parseChange(symbol, payload);
      if (changePercent === null) continue;
      const fields = payload.split(',');
      const price = Number(fields.find((x) => Number.isFinite(Number(x)) && x !== '') ?? 0);
      out.push({ symbol, price, changePercent, timestamp: now });
    }
    return out;
  }
}
