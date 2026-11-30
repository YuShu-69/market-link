import type { DataSource, DataSourceMode } from '../types';
import { SCENARIOS } from './DataSource';

/**
 * 模拟数据源（V1 默认）
 * - random：随机游走，围绕 0 小幅波动
 * - scenario：预设场景基线 + 微小扰动
 * - subscribe：定时器定时推送（默认 5s）
 */
export class MockDataSource implements DataSource {
  id = 'mock';
  name = '模拟数据';
  private mode: DataSourceMode = 'random';
  private scenarioName = '加息冲击';
  private nodeIds: string[];
  private quotes: Record<string, number> = {};
  private listeners = new Set<(q: Record<string, number>) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private intervalMs: number;

  constructor(nodeIds: string[], intervalMs = 5000) {
    this.nodeIds = nodeIds;
    this.intervalMs = intervalMs;
    this.nodeIds.forEach((id) => (this.quotes[id] = 0));
  }

  private nextQuotes(): Record<string, number> {
    const baseline = this.mode === 'scenario' ? (SCENARIOS[this.scenarioName] ?? {}) : {};
    const result: Record<string, number> = {};
    for (const id of this.nodeIds) {
      const base = baseline[id] ?? 0;
      // 随机游走：围绕基线 ±0.6 波动，并向基线缓慢回归
      const noise = (Math.random() - 0.5) * 1.2;
      const prev = this.quotes[id] ?? 0;
      const next = base + (prev - base) * 0.4 + noise;
      result[id] = Math.max(-8, Math.min(8, +next.toFixed(2)));
    }
    this.quotes = result;
    return { ...result };
  }

  async getQuotes(): Promise<Record<string, number>> {
    return this.nextQuotes();
  }

  subscribe(cb: (quotes: Record<string, number>) => void): () => void {
    this.listeners.add(cb);
    if (!this.timer) {
      this.timer = setInterval(() => {
        const q = this.nextQuotes();
        this.listeners.forEach((fn) => fn({ ...q }));
      }, this.intervalMs);
    }
    return () => {
      this.listeners.delete(cb);
      if (this.listeners.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  getStatus(): 'connected' | 'disconnected' {
    return 'connected';
  }

  setMode(mode: DataSourceMode): void {
    this.mode = mode;
  }

  setScenario(name: string): void {
    if (SCENARIOS[name]) {
      this.scenarioName = name;
      this.mode = 'scenario';
    }
  }

  getMode(): DataSourceMode {
    return this.mode;
  }

  getScenarioName(): string {
    return this.scenarioName;
  }
}
