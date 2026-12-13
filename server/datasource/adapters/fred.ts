/**
 * 美债收益率行情适配器（V3-T1 改造：免 key）。
 *
 * ⚠️ 背景：原实现走 FRED API（需注册账号 + API key）。用户反馈 FRED 网站无法注册/登录，
 * 且实测 FRED 官网 CSV 端点虽免 key 但服务器响应长达 13 秒，不适合 30s 刷新周期。
 *
 * 现改用【美国财政部官方每日收益率 CSV】——免 key、免注册、官方权威、2 秒返回：
 * https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{year}/all?type=daily_treasury_yield_curve&field_tdr_date_value={year}&page&_format=csv
 *
 * 数据：每行一个交易日，列含 "2 Yr" / "10 Yr" 等期限收益率（百分数）。
 * 涨跌幅近似：取最近两期收益率之差（百分点变化），如 4.93→4.88 记为 -0.05，供脑图调控使用。
 *
 * 保留 adapter id 'fred' 与 symbol（DGS2/DGS10）不变，避免改动 symbolMap 与前端。
 */
import type { Quote, QuoteAdapter } from '../types';

const TREASURY_CSV = (year: number) =>
  `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;

/** symbol -> CSV 列名 */
const COLUMN: Record<string, string> = {
  DGS2: '2 Yr',
  DGS10: '10 Yr',
};

export class FredAdapter implements QuoteAdapter {
  id = 'fred';
  name = '美债收益率（财政部）';
  symbols: string[];

  constructor(symbols: string[]) {
    this.symbols = symbols;
  }

  async fetch(symbols: string[]): Promise<Quote[]> {
    if (symbols.length === 0) return [];
    const year = new Date().getFullYear();
    const res = await fetch(TREASURY_CSV(year), { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`treasury HTTP ${res.status}`);
    const csv = await res.text();
    const lines = csv.trim().split(/\r?\n/);
    if (lines.length < 2) throw new Error('treasury CSV 无数据');

    // 解析表头（带引号的列名）
    const header = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim());
    // CSV 按日期倒序（最新在前），过滤掉列数不符的行
    const rows = lines.slice(1).map((line) => line.split(',')).filter((cols) => cols.length === header.length);

    const out: Quote[] = [];
    for (const symbol of symbols) {
      const colName = COLUMN[symbol];
      if (!colName) continue;
      const idx = header.indexOf(colName);
      if (idx < 0) continue;
      // 取最近两个有效值（跳过 N/A / 空）
      const values: Array<{ v: number }> = [];
      for (const cols of rows) {
        const raw = cols[idx]?.replace(/^"|"$/g, '').trim() ?? '';
        const v = Number(raw);
        if (raw === '' || raw === 'N/A' || !Number.isFinite(v)) continue;
        values.push({ v });
        if (values.length >= 2) break;
      }
      if (values.length < 2) continue;
      out.push({
        symbol,
        price: values[0].v,
        changePercent: +(values[0].v - values[1].v).toFixed(2),
        timestamp: Date.now(),
      });
    }
    return out;
  }
}
