/**
 * 实时行情数据源（V3-T3，前端侧）。
 *
 * 遵循 V2 的 DataSource 抽象：脑图/引擎只依赖本接口，不感知后端聚合细节。
 * 后端聚合多源（新浪/CoinGecko/FRED）后统一输出 { nodeId: changePercent }，
 * 前端只调同源 /api/quotes，避免跨域与密钥泄露。
 *
 * 关键：行情刷新视为「状态更新」不入撤销栈（由 App 走 applyQuotes，与 V2 模拟推送一致）。
 */
import type { DataSource, DataSourceMode, SourceHealthInfo } from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

interface QuotesResponse {
  quotes: Record<string, number>;
  status: 'connected' | 'degraded' | 'disconnected';
  timestamp: number;
}

interface StatusResponse {
  status: 'connected' | 'degraded' | 'disconnected';
  sources: SourceHealthInfo[];
  refreshIntervalMs: number;
}

export class RealDataSource implements DataSource {
  id = 'realtime';
  name = '实时行情';
  private listeners = new Set<(q: Record<string, number>) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private status: 'connected' | 'disconnected' = 'disconnected';
  private intervalMs: number;
  private sources: SourceHealthInfo[] = [];
  private lastTimestamp: number | null = null;

  constructor(intervalMs = 30_000) {
    this.intervalMs = intervalMs;
  }

  async getQuotes(): Promise<Record<string, number>> {
    const res = await fetch(`${API_BASE}/api/quotes`, { signal: AbortSignal.timeout(40_000) });
    if (!res.ok) {
      this.status = 'disconnected';
      throw new Error(`行情接口 HTTP ${res.status}`);
    }
    const data = (await res.json()) as QuotesResponse;
    this.status = data.status === 'disconnected' ? 'disconnected' : 'connected';
    this.lastTimestamp = data.timestamp;
    return data.quotes;
  }

  /** 拉取源健康状态（供 UI 展示「重连中/断连」） */
  async getHealth(): Promise<{ status: string; sources: SourceHealthInfo[]; refreshIntervalMs: number }> {
    try {
      const res = await fetch(`${API_BASE}/api/quotes/status`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as StatusResponse;
      this.sources = data.sources;
      return data;
    } catch {
      return { status: this.status, sources: this.sources, refreshIntervalMs: this.intervalMs };
    }
  }

  subscribe(cb: (quotes: Record<string, number>) => void): () => void {
    this.listeners.add(cb);
    if (!this.timer) {
      // 先立即推一帧，再按周期刷新
      this.tick();
      this.timer = setInterval(() => this.tick(), this.intervalMs);
    }
    return () => {
      this.listeners.delete(cb);
      if (this.listeners.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  private async tick(): Promise<void> {
    try {
      const q = await this.getQuotes();
      this.listeners.forEach((fn) => fn({ ...q }));
    } catch {
      this.status = 'disconnected';
      // 断连不中断订阅：下个周期自动重试（后端侧亦有指数退避）
    }
  }

  getStatus(): 'connected' | 'disconnected' {
    return this.status;
  }

  /** 用户级刷新频率覆盖（同步到后端） */
  async setRefreshInterval(ms: number): Promise<void> {
    try {
      const res = await fetch(`${API_BASE}/api/quotes/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshIntervalMs: ms }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        this.intervalMs = ms;
        // 重建定时器以应用新周期
        if (this.timer) {
          clearInterval(this.timer);
          this.timer = setInterval(() => this.tick(), this.intervalMs);
        }
      }
    } catch {
      /* 配置失败静默，保留当前周期 */
    }
  }

  getLastTimestamp(): number | null {
    return this.lastTimestamp;
  }

  setMode(_mode: DataSourceMode): void {
    // 实时模式无随机/场景子模式，空实现以符合接口
  }
}
