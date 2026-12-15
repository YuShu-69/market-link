/**
 * 数据归属工具（V4-T5 用户数据隔离）。
 * - 登录用户：数据归其 user_id
 * - 游客 / 未识别：归初始管理员（历史数据兼容：V3 时期的数据都归 admin）
 * 这样既实现"跨用户不可读写"，又不破坏游客查看脑图、历史数据可见的既有体验。
 */
import type { Context } from 'hono';
import { sqlite } from '../db/client';
import { resolveAuthUser, type AuthUser } from './auth';

let cachedAdminId: number | null = null;

/** 初始管理员 id（历史数据归属者），缓存避免每次查库 */
export function getOwnerAdminId(): number {
  if (cachedAdminId !== null) return cachedAdminId;
  try {
    const row = sqlite.prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1").get() as { id: number } | undefined;
    cachedAdminId = row ? Number(row.id) : 1;
  } catch {
    cachedAdminId = 1;
  }
  return cachedAdminId;
}

/** 使管理员 id 缓存失效（创建/删除管理员后调用） */
export function invalidateAdminId(): void {
  cachedAdminId = null;
}

/** 解析当前请求的归属 user_id */
export async function resolveOwnerId(c: Context): Promise<{ userId: number; user: AuthUser | null }> {
  const user = await resolveAuthUser(c);
  return { userId: user ? user.id : getOwnerAdminId(), user };
}
