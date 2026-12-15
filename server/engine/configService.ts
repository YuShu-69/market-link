/**
 * 运行参数配置服务（V3-T10）。
 * - 配置缓存：读取走内存缓存，修改后即时失效重建
 * - 帮助元数据：每条含 label/description/min/max/default/unit，供 UI 防误调
 * - 相关性参数（corr_window/corr_threshold/history_days）修改需触发矩阵重算
 */
import { sqlite, initDb } from '../db/client';

// 确保表结构就绪（initDb 幂等；生产由 index.ts 调用，单测/独立使用时此处兜底）
initDb();

export interface ConfigItem {
  key: string;
  value: string;
  category: string;
  label: string;
  description: string;
  minValue: number | null;
  maxValue: number | null;
  defaultValue: string;
  unit: string;
  updatedAt: number;
}

/** 会触发相关性矩阵重算的参数 */
const RECALC_KEYS = new Set(['corr_window', 'corr_threshold', 'history_days']);

/** 相关性参数变更的回调（由外部注册，避免循环依赖） */
let onRecalc: ((window: number, threshold: number, days: number) => void) | null = null;
export function registerRecalcHandler(fn: (window: number, threshold: number, days: number) => void): void {
  onRecalc = fn;
}

let cache: ConfigItem[] | null = null;

function rowToItem(r: Record<string, unknown>): ConfigItem {
  return {
    key: String(r.key),
    value: String(r.value),
    category: String(r.category),
    label: String(r.label),
    description: String(r.description),
    minValue: r.min_value === null ? null : Number(r.min_value),
    maxValue: r.max_value === null ? null : Number(r.max_value),
    defaultValue: String(r.default_value),
    unit: String(r.unit),
    updatedAt: Number(r.updated_at),
  };
}

/** 读取全部配置（带缓存） */
export function getAllConfig(): ConfigItem[] {
  if (!cache) {
    const rows = sqlite.prepare('SELECT * FROM app_config ORDER BY key').all() as Record<string, unknown>[];
    cache = rows.map(rowToItem);
  }
  return cache;
}

/** 按 key 取数值（类型化，缺省回退 defaultValue） */
export function getNumber(key: string): number {
  const item = getAllConfig().find((c) => c.key === key);
  if (!item) return NaN;
  const n = Number(item.value);
  return Number.isFinite(n) ? n : Number(item.defaultValue);
}

/** 更新单个配置：校验范围，命中相关性参数则触发重算 */
export function updateConfig(key: string, rawValue: unknown): {
  ok: boolean;
  error?: string;
  item?: ConfigItem;
  recalcTriggered?: boolean;
} {
  const item = getAllConfig().find((c) => c.key === key);
  if (!item) return { ok: false, error: `未知参数 ${key}` };
  const value = String(rawValue).trim();
  const hasRange = item.minValue !== null || item.maxValue !== null;
  if (hasRange) {
    // 有范围约束的参数必须是数值（价格/窗口/阈值等）
    const num = Number(value);
    if (!Number.isFinite(num)) return { ok: false, error: `${key} 必须是数值` };
    if (item.minValue !== null && num < item.minValue) return { ok: false, error: `${key} 不能小于 ${item.minValue}` };
    if (item.maxValue !== null && num > item.maxValue) return { ok: false, error: `${key} 不能大于 ${item.maxValue}` };
  }
  // 无范围约束（如微信号）允许任意字符串；空值也允许（清空配置）

  const now = Date.now();
  sqlite.prepare('UPDATE app_config SET value=?, updated_at=? WHERE key=?').run(value, now, key);
  cache = null; // 失效重建

  let recalcTriggered = false;
  if (RECALC_KEYS.has(key) && onRecalc) {
    try {
      onRecalc(getNumber('corr_window'), getNumber('corr_threshold'), getNumber('history_days'));
      recalcTriggered = true;
    } catch {
      recalcTriggered = false;
    }
  }
  return { ok: true, item: getAllConfig().find((c) => c.key === key), recalcTriggered };
}

/** 失效配置缓存（供 asset 类如二维码的独立写入后调用） */
export function invalidateConfigCache(): void {
  cache = null;
}

/** 恢复某参数为默认值 */
export function resetConfig(key: string): { ok: boolean; error?: string; item?: ConfigItem } {
  const item = getAllConfig().find((c) => c.key === key);
  if (!item) return { ok: false, error: `未知参数 ${key}` };
  return updateConfig(key, item.defaultValue);
}
