/**
 * 鉴权中间件（V4-T3）。
 *
 * - requireAuth：需登录，否则 401
 * - requireRole(...roles)：需指定角色，否则 403
 * - 每次请求校验 JWT 签名 + tokenVersion + 用户状态（封禁立即失效）
 * - 用户身份注入 c.get('authUser')，下游直接取用
 */
import { createMiddleware } from 'hono/factory';
import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { sqlite } from '../db/client';
import { verifyToken, COOKIE_NAME } from '../auth/crypto';

export interface AuthUser {
  id: number;
  username: string;
  role: string;
  tokenVersion: number;
}

/** 解析当前请求的用户（不抛错） */
export async function resolveAuthUser(c: Context): Promise<AuthUser | null> {
  const token = getCookie(c, COOKIE_NAME);
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload) return null;
  const row = sqlite.prepare('SELECT id, username, role, status, token_version FROM users WHERE id = ?').get(payload.userId) as {
    id: number; username: string; role: string; status: string; token_version: number;
  } | undefined;
  if (!row || row.status !== 'active') return null;
  if (Number(row.token_version) !== payload.tokenVersion) return null;
  return { id: Number(row.id), username: row.username, role: row.role, tokenVersion: Number(row.token_version) };
}

/** 需登录 */
export const requireAuth = createMiddleware(async (c, next) => {
  const user = await resolveAuthUser(c);
  if (!user) return c.json({ ok: false, error: '请先登录' }, 401);
  c.set('authUser', user);
  await next();
});

/** 需指定角色（admin / member 等） */
export function requireRole(...roles: string[]) {
  return createMiddleware(async (c, next) => {
    const user = (c.get('authUser') as AuthUser | undefined) ?? await resolveAuthUser(c);
    if (!user) return c.json({ ok: false, error: '请先登录' }, 401);
    if (!roles.includes(user.role)) return c.json({ ok: false, error: '权限不足' }, 403);
    c.set('authUser', user);
    await next();
  });
}

/** 便捷：取当前用户（供路由内使用） */
export function currentUser(c: Context): AuthUser | null {
  return (c.get('authUser') as AuthUser | undefined) ?? null;
}
