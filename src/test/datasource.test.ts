import { describe, it, expect } from 'vitest';
import { MockDataSource } from '../datasource/MockDataSource';
import { SCENARIOS } from '../datasource/DataSource';

describe('模拟数据源', () => {
  it('getQuotes 返回所有节点的涨跌幅且在 [-8, 8] 区间', async () => {
    const ds = new MockDataSource(['gold', 'btc', 'ashare'], 100000);
    const q = await ds.getQuotes();
    expect(Object.keys(q)).toHaveLength(3);
    for (const v of Object.values(q)) {
      expect(v).toBeGreaterThanOrEqual(-8);
      expect(v).toBeLessThanOrEqual(8);
    }
  });

  it('预设场景：基线方向正确（加息→美元涨、黄金跌）', async () => {
    const ds = new MockDataSource(['dxy', 'gold'], 100000);
    ds.setScenario('加息冲击');
    // 多次采样取均值，消除随机扰动
    let dxy = 0, gold = 0;
    for (let i = 0; i < 20; i++) {
      const q = await ds.getQuotes();
      dxy += q['dxy']; gold += q['gold'];
    }
    expect(dxy / 20).toBeGreaterThan(1);
    expect(gold / 20).toBeLessThan(-1);
  });

  it('连接状态与模式切换', () => {
    const ds = new MockDataSource(['gold'], 100000);
    expect(ds.getStatus()).toBe('connected');
    expect(ds.getMode()).toBe('random');
    ds.setScenario('避险升温');
    expect(ds.getMode()).toBe('scenario');
    expect(ds.getScenarioName()).toBe('避险升温');
  });

  it('已内置 3 个预设场景', () => {
    expect(Object.keys(SCENARIOS).length).toBeGreaterThanOrEqual(3);
  });
});
