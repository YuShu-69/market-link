import { describe, it, expect } from 'vitest';
import { msUntilNextRun } from './historyScheduler';

describe('V3-T4 定时调度时刻计算', () => {
  it('返回正数且不超过 24 小时', () => {
    const ms = msUntilNextRun(new Date('2026-12-13T00:00:00Z'));
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });

  it('目标时刻前算出剩余时间，目标时刻后跨到次日', () => {
    // UTC 07:00（目标 07:30 前 30 分钟）
    const before = msUntilNextRun(new Date('2026-12-13T07:00:00Z'));
    expect(before).toBe(30 * 60 * 1000);
    // UTC 08:00（目标已过，剩 23.5 小时）
    const after = msUntilNextRun(new Date('2026-12-13T08:00:00Z'));
    expect(after).toBe(23.5 * 60 * 60 * 1000);
  });
});
