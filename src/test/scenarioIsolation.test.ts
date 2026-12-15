import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * 场景数据隔离回归测试（V4-T5 遗漏项）：
 * 场景必须按 user_id 分区存储，A/B 用户互不可见，游客独立。
 */
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.resetModules();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  });
});

describe('场景按用户隔离', () => {
  it('初始 guest 分区，旧全局数据迁移到 guest', async () => {
    store.set('market-link:scenarios', JSON.stringify([{ name: '旧场景', savedAt: 1, graph: { nodes: {}, edges: [] } }]));
    const { useGraphStore } = await import('../store/graphStore');
    expect(useGraphStore.getState().scenarios.some((s) => s.name === '旧场景')).toBe(true);
    expect(store.has('market-link:scenarios:guest')).toBe(true);
    expect(store.has('market-link:scenarios')).toBe(false); // 旧 key 已迁移删除
  });

  it('A 用户存场景后，切到 B 用户看不到；切回 A 恢复', async () => {
    const { useGraphStore } = await import('../store/graphStore');
    const st = useGraphStore;
    // 模拟 A 登录
    st.getState().setScenarioOwner(1);
    st.getState().saveScenario('A的场景');
    expect(store.get('market-link:scenarios:u1')).toContain('A的场景');
    // 切到 B
    st.getState().setScenarioOwner(2);
    expect(st.getState().scenarios.some((s) => s.name === 'A的场景')).toBe(false);
    st.getState().saveScenario('B的场景');
    expect(store.get('market-link:scenarios:u2')).toContain('B的场景');
    expect(store.get('market-link:scenarios:u2')).not.toContain('A的场景');
    // 切回 A
    st.getState().setScenarioOwner(1);
    expect(st.getState().scenarios.some((s) => s.name === 'A的场景')).toBe(true);
    expect(st.getState().scenarios.some((s) => s.name === 'B的场景')).toBe(false);
  });

  it('登出回 guest 分区，看不到登录用户的场景', async () => {
    const { useGraphStore } = await import('../store/graphStore');
    const st = useGraphStore;
    st.getState().setScenarioOwner(1);
    st.getState().saveScenario('私密场景');
    st.getState().setScenarioOwner(null);
    expect(st.getState().scenarios.some((s) => s.name === '私密场景')).toBe(false);
  });
});
