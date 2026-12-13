/**
 * 前端运行参数读取 + 用户级覆盖（V3-T10）。
 *
 * - 系统级参数：从后端 /api/admin/config 拉取（含帮助元数据），只读展示
 * - 用户级参数（alpha/refresh_ms）：用户可在前端覆盖，存 localStorage，不污染系统默认
 * - 用户覆盖优先于后端默认值
 */
import { getAdminConfig, type ConfigItem } from '../ai/client';

const USER_CONFIG_KEY = 'market-link:user-config';

export interface RuntimeConfig {
  items: ConfigItem[];
  loaded: boolean;
}

let state: RuntimeConfig = { items: [], loaded: false };
const listeners = new Set<() => void>();

function emit(): void { listeners.forEach((fn) => fn()); }

export function subscribeConfig(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getConfigState(): RuntimeConfig { return state; }

/** 加载后端配置（失败则用内置默认，保证前端不崩） */
export async function loadRuntimeConfig(): Promise<void> {
  try {
    const res = await getAdminConfig();
    state = { items: res.items ?? [], loaded: true };
  } catch {
    state = { items: FALLBACK_ITEMS, loaded: true };
  }
  emit();
}

/** 用户级覆盖读写 */
export function getUserOverride(key: string): string | null {
  try {
    const raw = localStorage.getItem(USER_CONFIG_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[key] ?? null;
  } catch { return null; }
}

export function setUserOverride(key: string, value: string): void {
  try {
    const raw = localStorage.getItem(USER_CONFIG_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[key] = value;
    localStorage.setItem(USER_CONFIG_KEY, JSON.stringify(map));
  } catch { /* 存储不可用静默降级 */ }
}

/** 取参数生效值：用户覆盖 > 后端 value > 后端 default > fallback */
export function resolveValue(key: string): number {
  const override = getUserOverride(key);
  if (override !== null && Number.isFinite(Number(override))) return Number(override);
  const item = state.items.find((c) => c.key === key);
  if (item) {
    const n = Number(item.value);
    return Number.isFinite(n) ? n : Number(item.defaultValue);
  }
  const fb = FALLBACK_ITEMS.find((c) => c.key === key);
  return fb ? Number(fb.defaultValue) : NaN;
}

/** 取参数帮助元数据（供 UI 展示防误调） */
export function getConfigMeta(key: string): ConfigItem | undefined {
  return state.items.find((c) => c.key === key) ?? FALLBACK_ITEMS.find((c) => c.key === key);
}

/** 后端不可用时的内置默认（与后端 DDL 一致） */
const FALLBACK_ITEMS: ConfigItem[] = [
  { key: 'corr_window', value: '60', category: 'system', label: '相关性窗口', description: '计算板块关联时参考最近多少个交易日。调大更平滑稳定但反应变慢；调小更敏感但易受噪声干扰。', minValue: 20, maxValue: 120, defaultValue: '60', unit: '日', updatedAt: 0 },
  { key: 'corr_threshold', value: '0.3', category: 'system', label: '相关性阈值', description: '相关系数绝对值低于此值视为弱关联、不连边。调大只留强关联；调小关联更全但噪声增多。', minValue: 0.2, maxValue: 0.6, defaultValue: '0.3', unit: '', updatedAt: 0 },
  { key: 'history_days', value: '250', category: 'system', label: '历史回溯', description: '拉取多少天历史行情用于计算。调大样本更充分；调小更聚焦近期但波动大。', minValue: 120, maxValue: 500, defaultValue: '250', unit: '日', updatedAt: 0 },
  { key: 'alpha', value: '0.6', category: 'user-default', label: '混合 α', description: '最终权重中「专家规则」的占比。调大更信常识规则；调小更信数据统计（相关≠因果）。', minValue: 0, maxValue: 1, defaultValue: '0.6', unit: '', updatedAt: 0 },
  { key: 'refresh_ms', value: '30000', category: 'user-default', label: '刷新频率', description: '实时模式下拉取行情的时间间隔。调大更省额度；调小更及时但易触发限频。', minValue: 5000, maxValue: 60000, defaultValue: '30000', unit: '毫秒', updatedAt: 0 },
];
