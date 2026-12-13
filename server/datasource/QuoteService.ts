/**
 * 行情聚合服务（V3-T1 + T2）。
 *
 * 职责：
 * - 聚合多源 adapter（新浪主力 / CoinGecko / FRED），统一输出 nodeId -> changePercent
 * - symbolMap 映射（symbol -> nodeId）
 * - 缓存降频：同一 symbol 在刷新周期内不重复请求（默认 30s，可配 5/30/60s）
 * - 断连重试：指数退避（1s→2s→4s），连续失败标记源 degraded/disconnected
 * - 健康状态：供 /api/health 上报各源状态
 *
 * 设计：行情刷新是「状态更新」不改图结构，不进撤销栈（与 V2 模拟推送一致）。
 */
import type { Quote, QuoteAdapter, SourceHealth, SourceStatus } from './types';
import { mappingsBySource, symbolToNodeId } from './symbolMap';
import { SinaAdapter } from './adapters/sina';
import { CoinGeckoAdapter } from './adapters/coingecko';
import { FredAdapter } from './adapters/fred';
import { ensureProxyCA } from './proxyCA';

// 构造 adapter 前确保 Node 信任代理 CA（本地/线上无此文件时零影响）
ensureProxyCA();

export interface QuoteServiceOptions {
  /** 刷新周期（毫秒），默认 30s */
  refreshIntervalMs?: number;
}

/** 缓存项 */
interface CacheEntry {
  quotes: Quote[];
  fetchedAt: number;
}

export class QuoteService {
  private adapters: QuoteAdapter[];
  private health: Record<string, SourceHealth> = {};
  private cache: Record<string, CacheEntry> = {};
  private refreshIntervalMs: number;
  private symbolToNode = symbolToNodeId();

  constructor(opts: QuoteServiceOptions = {}) {
    this.refreshIntervalMs = opts.refreshIntervalMs ?? 30_000;
    const sinaSymbols = mappingsBySource('sina').map((m) => m.symbol);
    const cgSymbols = mappingsBySource('coingecko').map((m) => m.symbol);
    const fredSymbols = mappingsBySource('fred').map((m) => m.symbol);
    this.adapters = [
      new SinaAdapter(sinaSymbols),
      new CoinGeckoAdapter(cgSymbols),
      new FredAdapter(fredSymbols),
    ];
    for (const a of this.adapters) {
      this.health[a.id] = {
        id: a.id,
        status: 'connected',
        lastOkAt: null,
        lastError: null,
        consecutiveFailures: 0,
      };
    }
  }

  /** 更新刷新周期（用户级覆盖，5/30/60s） */
  setRefreshInterval(ms: number): void {
    if ([5_000, 30_000, 60_000].includes(ms)) this.refreshIntervalMs = ms;
  }

  getRefreshInterval(): number {
    return this.refreshIntervalMs;
  }

  /** 带指数退避的单源拉取：最多 2 次尝试（0.5s 退避）。
   *  短退避是有意的——对网络不可达的源（如沙箱下的 CoinGecko）快速降级，
   *  避免每次行情都阻塞 20+ 秒；缓存期内不会重复拉取。 */
  private async fetchWithRetry(adapter: QuoteAdapter, symbols: string[]): Promise<Quote[]> {
    const delays = [500];
    let lastErr: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        const quotes = await adapter.fetch(symbols);
        this.markOk(adapter.id);
        return quotes;
      } catch (err) {
        lastErr = err;
        // 配置缺失类错误（如无 FRED key）不重试，直接降级
        if (err instanceof Error && /未配置|降级/.test(err.message)) break;
        if (attempt === delays.length) break;
        await new Promise((r) => setTimeout(r, delays[attempt]));
      }
    }
    this.markFail(adapter.id, lastErr instanceof Error ? lastErr.message : String(lastErr));
    return []; // 优雅降级：该源本轮无数据，不影响其他源
  }

  private markOk(id: string): void {
    const h = this.health[id];
    h.status = 'connected';
    h.lastOkAt = Date.now();
    h.lastError = null;
    h.consecutiveFailures = 0;
  }

  private markFail(id: string, error: string): void {
    const h = this.health[id];
    h.consecutiveFailures++;
    h.lastError = error;
    // 连续失败 1 次标记 degraded，3 次以上 disconnected
    h.status = h.consecutiveFailures >= 3 ? 'disconnected' : 'degraded';
  }

  /**
   * 拉取全部行情（带缓存降频）。
   * @param force 跳过缓存强制刷新（手动触发）
   * @returns nodeId -> changePercent
   */
  async getQuotes(force = false): Promise<Record<string, number>> {
    const now = Date.now();
    const allQuotes: Quote[] = [];

    for (const adapter of this.adapters) {
      const cached = this.cache[adapter.id];
      const fresh = cached && now - cached.fetchedAt < this.refreshIntervalMs;
      if (fresh && !force) {
        allQuotes.push(...cached.quotes);
        continue;
      }
      const quotes = await this.fetchWithRetry(adapter, adapter.symbols);
      // 即使失败也缓存空结果并设置时间戳，避免每个请求都重试风暴
      this.cache[adapter.id] = { quotes, fetchedAt: Date.now() };
      allQuotes.push(...quotes);
    }

    const result: Record<string, number> = {};
    for (const q of allQuotes) {
      const nodeId = this.symbolToNode[q.symbol];
      if (nodeId) result[nodeId] = q.changePercent;
    }
    return result;
  }

  /** 各源健康状态 */
  getSourceHealth(): SourceHealth[] {
    return Object.values(this.health).map((h) => ({ ...h }));
  }

  /** 整体状态：任一源 connected 即 connected；否则按最差情况 */
  getOverallStatus(): SourceStatus {
    const statuses = Object.values(this.health).map((h) => h.status);
    if (statuses.includes('connected')) return 'connected';
    if (statuses.includes('degraded')) return 'degraded';
    return 'disconnected';
  }
}

/** 单例（服务进程级共享缓存与健康状态） */
let instance: QuoteService | null = null;

export function getQuoteService(): QuoteService {
  if (!instance) instance = new QuoteService();
  return instance;
}
