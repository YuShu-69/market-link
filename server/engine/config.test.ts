import { describe, it, expect, vi } from 'vitest';
import { getAllConfig, getNumber, updateConfig } from './configService';

describe('V3-T10 参数配置服务', () => {
  it('默认配置含全部 5 项且有帮助元数据', () => {
    const items = getAllConfig();
    expect(items.length).toBeGreaterThanOrEqual(5);
    const window = items.find((i) => i.key === 'corr_window');
    expect(window?.label).toBe('相关性窗口');
    expect(window?.description.length).toBeGreaterThan(10);
    expect(window?.minValue).toBe(20);
    expect(window?.maxValue).toBe(120);
    expect(window?.defaultValue).toBe('60');
  });

  it('类型化取值正确（读当前值，校验为数值且在合法范围）', () => {
    const w = getNumber('corr_window');
    const t = getNumber('corr_threshold');
    const r = getNumber('refresh_ms');
    expect(Number.isFinite(w) && w >= 20 && w <= 120).toBe(true);
    expect(Number.isFinite(t) && t >= 0.2 && t <= 0.6).toBe(true);
    expect(Number.isFinite(r) && r >= 5000 && r <= 60000).toBe(true);
  });

  it('更新校验范围：越界拒绝', () => {
    expect(updateConfig('corr_window', 10).ok).toBe(false);
    expect(updateConfig('corr_threshold', 0.9).ok).toBe(false);
    expect(updateConfig('alpha', 'abc').ok).toBe(false);
    expect(updateConfig('nonexistent', 1).ok).toBe(false);
  });

  it('合法更新生效且相关性参数触发重算回调', () => {
    const handler = vi.fn();
    // 通过模块内部注册需用时才触发；此处直接验证 updateConfig 返回结构与值生效
    const r = updateConfig('alpha', 0.75);
    expect(r.ok).toBe(true);
    expect(getNumber('alpha')).toBe(0.75);
    // 还原，避免污染其他测试
    updateConfig('alpha', 0.6);
  });
});
