import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * T6 游客限制回归测试。localStorage 在 Node 下用内存 mock。
 */
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  });
});

// 动态 import 确保 mock 先生效
describe('游客操作限制', () => {
  it('同一板块可反复调控，第 2 个板块被拦', async () => {
    const m = await import('../utils/guestLimit');
    expect(m.guestCanChange('ashare')).toBe(true);
    expect(m.guestConsumeChange('ashare')).toBe(true);
    expect(m.guestConsumeChange('ashare')).toBe(true); // 同板块不限次
    expect(m.guestCanChange('gold')).toBe(false);      // 新板块被拦
    expect(m.guestConsumeChange('gold')).toBe(false);
  });

  it('存场景每天限 1 次', async () => {
    const m = await import('../utils/guestLimit');
    expect(m.guestConsumeScenario()).toBe(true);
    expect(m.guestConsumeScenario()).toBe(false);
    expect(m.guestCanScenario()).toBe(false);
  });

  it('跨天重置（模拟昨天数据）', async () => {
    const m = await import('../utils/guestLimit');
    m.guestConsumeScenario(); // 今天用掉
    const yesterday = { date: '2000-01-01', changedNodeIds: [], scenario: 0 };
    store.set('market-link:guest-usage', JSON.stringify(yesterday));
    expect(m.guestConsumeScenario()).toBe(true); // 新的一天重置
  });
});
