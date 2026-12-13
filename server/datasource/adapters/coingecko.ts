/**
 * CoinGecko 行情适配器（V3-T1，加密货币，免费无 key）。
 * 接口：/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true
 * 沙箱网络受限时 fetch 抛错，由 QuoteService 捕获降级，不影响主力源。
 */
import type { Quote, QuoteAdapter } from '../types';

const CG_URL = 'https://api.coingecko.com/api/v3/simple/price';

export class CoinGeckoAdapter implements QuoteAdapter {
  id = 'coingecko';
  name = 'CoinGecko';
  symbols: string[];

  constructor(symbols: string[]) {
    this.symbols = symbols;
  }

  async fetch(symbols: string[]): Promise<Quote[]> {
    if (symbols.length === 0) return [];
    const url = `${CG_URL}?ids=${symbols.join(',')}&vs_currencies=usd&include_24hr_change=true`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`coingecko HTTP ${res.status}`);
    const data = (await res.json()) as Record<string, { usd?: number; usd_24h_change?: number }>;
    const now = Date.now();
    const out: Quote[] = [];
    for (const [symbol, v] of Object.entries(data)) {
      if (typeof v.usd_24h_change !== 'number') continue;
      out.push({
        symbol,
        price: v.usd ?? 0,
        changePercent: +v.usd_24h_change.toFixed(2),
        timestamp: now,
      });
    }
    return out;
  }
}
