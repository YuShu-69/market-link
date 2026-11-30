import type { DataSource, DataSourceMode } from '../types';

/** 数据源注册表（可拔插） */
export const dataSources: Record<string, DataSource> = {};

export function registerDataSource(ds: DataSource): void {
  dataSources[ds.id] = ds;
}

/** 默认数据源 id */
export const DEFAULT_DATASOURCE_ID = 'mock';

/**
 * 预设场景：不同事件冲击下各板块的涨跌幅基线（百分比）。
 * 未列出的节点视为 0，由随机游走叠加微小扰动。
 */
export const SCENARIOS: Record<string, Record<string, number>> = {
  '加息冲击': {
    fed: 3, ust10y: 2.5, ust2y: 2, rateExpect: 3, dxy: 2,
    sp500: -2.2, nasdaq: -2.8, gold: -1.5, btc: -3, emerging: -1.8,
    inflation: 1, cny: -0.8,
  },
  '避险升温': {
    geopolitics: 4, gold: 2.6, silver: 2, oil: 2.2, brent: 2,
    sp500: -1.8, nasdaq: -2, btc: -2.4, emerging: -1.5, dxy: 0.8,
  },
  '全面复苏': {
    ashare: 2.2, csi300: 2, sp500: 1.6, nasdaq: 2, copper: 2.4,
    oil: 1.8, semiconductor: 2.6, consumer: 1.5, btc: 1.2, pboc: 0.5,
  },
};

export type { DataSource, DataSourceMode };
