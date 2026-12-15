/**
 * 功能开关判定（V4-T18）：让 features 表的开关真正控制后端行为。
 * - ai_analysis：关时拒绝 /api/analyze
 * - data_driven / mixed_mode：关时对应权重模式不可用（前端据 /api/features 隐藏按钮，后端权重注入兜底）
 * - ocr：关时 OCR 接口不可用
 * 缓存短时（5s），管理员改开关后最多 5s 生效；提供失效函数供管理路由即时刷新。
 */
import { sqlite } from '../db/client';

let cache: { flags: Record<string, boolean>; at: number } | null = null;
const TTL = 5000;

export function getFeatureFlags(): Record<string, boolean> {
  if (cache && Date.now() - cache.at < TTL) return cache.flags;
  const rows = sqlite.prepare('SELECT key, enabled FROM features').all() as Array<{ key: string; enabled: number }>;
  const flags: Record<string, boolean> = {};
  for (const r of rows) flags[r.key] = !!r.enabled;
  cache = { flags, at: Date.now() };
  return flags;
}

/** 某功能是否开启；未配置默认开启（兼容旧库） */
export function isFeatureEnabled(key: string): boolean {
  const flags = getFeatureFlags();
  return key in flags ? flags[key] : true;
}

/** 管理员改开关后即时失效缓存 */
export function invalidateFeatureFlags(): void {
  cache = null;
}
