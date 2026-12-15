/**
 * 用户认证路由（V4-T2）：注册 / 登录 / 登出 / 当前用户。
 *
 * 安全要点：
 * - 密码 bcrypt 哈希，明文永不落库、不回传
 * - 登录签发 JWT（httpOnly + SameSite Cookie），7 天有效
 * - 登录失败不区分「用户不存在/密码错」，防账号枚举
 * - 所有用户输入参数绑定（防 SQL 注入），输出不含 password_hash
 * - 注册/登录写审计日志
 */
import { Hono } from 'hono';
import { setCookie, deleteCookie, getCookie } from 'hono/cookie';
import { sqlite } from '../db/client';
import { hashPassword, verifyPassword, signToken, verifyToken, COOKIE_NAME, COOKIE_MAX_AGE } from '../auth/crypto';
import { ensureDefaultAdmin } from '../auth/bootstrap';
import { requireAuth, currentUser } from '../middleware/auth';

export const authRoute = new Hono();

/** 当前用户视图（绝不含 password_hash） */
interface UserView {
  id: number;
  username: string;
  email: string;
  role: string;
  nickname: string;
  mustChangePassword: boolean;
  emailMasked: string;
}

function toUserView(row: Record<string, unknown>): UserView {
  const email = String(row.email ?? '');
  const at = email.indexOf('@');
  const masked = at > 4 ? email.slice(0, 4) + '***' + email.slice(at) : (at > 0 ? '***' + email.slice(at) : '***');
  return {
    id: Number(row.id),
    username: String(row.username),
    email,
    role: String(row.role),
    nickname: String(row.nickname ?? ''),
    mustChangePassword: !!row.must_change_password,
    emailMasked: masked,
  };
}

/** 写审计日志（失败不影响主流程） */
function audit(userId: number | null, type: string, action: string, detail: string, ip: string): void {
  try {
    sqlite.prepare('INSERT INTO logs (user_id, type, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userId, type, action, detail, ip, Date.now());
  } catch { /* 审计失败不阻断业务 */ }
}

function clientIp(c: { req: { header: (n: string) => string | undefined } }): string {
  return c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || '';
}

/** 记录登录失败；达到 5 次锁定 15 分钟，返回是否触发锁定 */
function recordLoginFailure(key: string, ip: string, account: string): boolean {
  const row = sqlite.prepare('SELECT failures FROM login_attempts WHERE key = ?').get(key) as { failures: number } | undefined;
  const failures = (row?.failures ?? 0) + 1;
  const lockedUntil = failures >= 5 ? Date.now() + 15 * 60 * 1000 : null;
  sqlite.prepare(`INSERT INTO login_attempts (key, failures, locked_until, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET failures=excluded.failures, locked_until=excluded.locked_until, updated_at=excluded.updated_at`)
    .run(key, failures, lockedUntil, Date.now());
  if (lockedUntil) audit(null, 'login', 'login_locked', `account=${account} ip=${ip}`, ip);
  return !!lockedUntil;
}

/** 注册：用户名 + 邮箱 + 密码 */
authRoute.post('/auth/register', async (c) => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const username = String(body.username ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');

  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return c.json({ ok: false, error: '用户名须为 3-20 位字母/数字/下划线' }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return c.json({ ok: false, error: '邮箱格式不正确' }, 400);
  }
  if (password.length < 6 || password.length > 72) {
    return c.json({ ok: false, error: '密码长度须为 6-72 位' }, 400);
  }

  const dup = sqlite.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email) as { id: number } | undefined;
  if (dup) return c.json({ ok: false, error: '用户名或邮箱已被注册' }, 409);

  const now = Date.now();
  const hash = await hashPassword(password);
  const info = sqlite.prepare(`
    INSERT INTO users (username, email, password_hash, role, status, token_version, nickname, must_change_password, created_at, updated_at)
    VALUES (?, ?, ?, 'user', 'active', 0, ?, 0, ?, ?)
  `).run(username, email, hash, username, now, now);
  const uid = Number(info.lastInsertRowid);
  audit(uid, 'operation', 'register', `username=${username}`, clientIp(c));

  const row = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(uid) as Record<string, unknown>;
  const token = await signToken({ userId: uid, role: 'user', tokenVersion: 0 });
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true, sameSite: 'Lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: COOKIE_MAX_AGE,
  });
  return c.json({ ok: true, user: toUserView(row) }, 201);
});

/** 登录：用户名或邮箱 + 密码 */
authRoute.post('/auth/login', async (c) => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const account = String(body.account ?? body.username ?? '').trim();
  const password = String(body.password ?? '');
  if (!account || !password) return c.json({ ok: false, error: '请输入账号和密码' }, 400);

  // V4-T7：登录失败锁定——按账号维度计数，连续失败 5 次锁 15 分钟
  const ip = clientIp(c);
  const lockKey = `login:${account.toLowerCase()}`;
  const lockRow = sqlite.prepare('SELECT failures, locked_until FROM login_attempts WHERE key = ?').get(lockKey) as { failures: number; locked_until: number | null } | undefined;
  if (lockRow?.locked_until && lockRow.locked_until > Date.now()) {
    const mins = Math.ceil((lockRow.locked_until - Date.now()) / 60000);
    return c.json({ ok: false, error: `登录失败次数过多，请 ${mins} 分钟后再试` }, 429);
  }
  if (lockRow?.locked_until && lockRow.locked_until <= Date.now()) {
    // 锁定期已过，重置计数
    sqlite.prepare('DELETE FROM login_attempts WHERE key = ?').run(lockKey);
  }

  const row = sqlite.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(account, account.toLowerCase()) as Record<string, unknown> | undefined;
  // 统一错误文案，防账号枚举
  const genericError = '账号或密码错误';
  if (!row) {
    recordLoginFailure(lockKey, ip, account);
    audit(null, 'login', 'login_fail', `account=${account} (no user)`, ip);
    return c.json({ ok: false, error: genericError }, 401);
  }
  if (row.status === 'banned') {
    audit(Number(row.id), 'login', 'login_fail', 'banned', clientIp(c));
    return c.json({ ok: false, error: '账号已被禁用' }, 403);
  }
  if (!(await verifyPassword(password, String(row.password_hash)))) {
    const locked = recordLoginFailure(lockKey, ip, account);
    audit(Number(row.id), 'login', 'login_fail', 'bad password', ip);
    if (locked) return c.json({ ok: false, error: '登录失败 5 次，账号已锁定 15 分钟' }, 429);
    return c.json({ ok: false, error: genericError }, 401);
  }

  const uid = Number(row.id);
  const now = Date.now();
  sqlite.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?').run(now, now, uid);
  sqlite.prepare('DELETE FROM login_attempts WHERE key = ?').run(lockKey); // 登录成功清除失败计数
  audit(uid, 'login', 'login_ok', `username=${row.username}`, ip);

  const token = await signToken({ userId: uid, role: String(row.role), tokenVersion: Number(row.token_version) });
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true, sameSite: 'Lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: COOKIE_MAX_AGE,
  });
  return c.json({ ok: true, user: toUserView(row) });
});

/** 登出：清 Cookie */
authRoute.post('/auth/logout', (c) => {
  const token = getCookie(c, COOKIE_NAME);
  if (token) {
    verifyToken(token).then((payload) => {
      if (payload) audit(payload.userId, 'login', 'logout', '', clientIp(c));
    }).catch(() => {});
  }
  deleteCookie(c, COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});

/** 当前用户（供前端路由守卫；未登录返回 authenticated:false，不算错误） */
authRoute.get('/auth/me', async (c) => {
  const token = getCookie(c, COOKIE_NAME);
  if (!token) return c.json({ authenticated: false, user: null });
  const payload = await verifyToken(token);
  if (!payload) return c.json({ authenticated: false, user: null });
  const row = sqlite.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId) as Record<string, unknown> | undefined;
  if (!row || row.status === 'banned') return c.json({ authenticated: false, user: null });
  // tokenVersion 不一致（封禁/改密后）视为失效
  if (Number(row.token_version) !== payload.tokenVersion) return c.json({ authenticated: false, user: null });
  return c.json({ authenticated: true, user: toUserView(row) });
});

/** 修改密码（V4-T4）：需登录 + 验旧密码，成功后递增 tokenVersion 使旧 token 失效 */
authRoute.post('/auth/change-password', requireAuth, async (c) => {
  const me = currentUser(c);
  if (!me) return c.json({ ok: false, error: '请先登录' }, 401);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const email = String(body.email ?? '').trim().toLowerCase();
  const oldPassword = String(body.oldPassword ?? '');
  const newPassword = String(body.newPassword ?? '');
  if (!email || !oldPassword || !newPassword) {
    return c.json({ ok: false, error: '请填写注册邮箱、旧密码和新密码' }, 400);
  }
  if (newPassword.length < 6 || newPassword.length > 72) return c.json({ ok: false, error: '新密码长度须为 6-72 位' }, 400);
  if (newPassword === oldPassword) return c.json({ ok: false, error: '新密码不能与旧密码相同' }, 400);

  // 核验完整注册邮箱（脱敏展示有意义：用户须知道完整邮箱才能改密）
  const row = sqlite.prepare('SELECT email, password_hash, token_version FROM users WHERE id = ?').get(me.id) as {
    email: string; password_hash: string; token_version: number;
  } | undefined;
  if (!row || row.email.toLowerCase() !== email) {
    audit(me.id, 'operation', 'change_password_fail', 'email mismatch', clientIp(c));
    return c.json({ ok: false, error: '注册邮箱不正确' }, 400);
  }
  if (!(await verifyPassword(oldPassword, row.password_hash))) {
    audit(me.id, 'operation', 'change_password_fail', 'bad old password', clientIp(c));
    return c.json({ ok: false, error: '旧密码不正确' }, 400);
  }

  const hash = await hashPassword(newPassword);
  sqlite.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, must_change_password = 0, updated_at = ? WHERE id = ?')
    .run(hash, Date.now(), me.id);
  audit(me.id, 'operation', 'change_password_ok', '', clientIp(c));
  // 递增 tokenVersion 后当前 token 失效，前端应引导重新登录
  return c.json({ ok: true, message: '密码已修改，请重新登录', requireRelogin: true });
});

/** 找回密码（V4-T4）：核实注册邮箱 + 原始密码，成功设新密码。错 5 次转由管理员处理 */
authRoute.post('/auth/forgot-password', async (c) => {
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const email = String(body.email ?? '').trim().toLowerCase();
  const originalPassword = String(body.originalPassword ?? '');
  const newPassword = String(body.newPassword ?? '');
  if (!email || !originalPassword || !newPassword) {
    return c.json({ ok: false, error: '请填写邮箱、原始密码与新密码' }, 400);
  }
  if (newPassword.length < 6 || newPassword.length > 72) return c.json({ ok: false, error: '新密码长度须为 6-72 位' }, 400);

  const ip = clientIp(c);
  const attemptKey = `forgot:${ip}`;
  const attempt = sqlite.prepare('SELECT failures FROM login_attempts WHERE key = ?').get(attemptKey) as { failures: number } | undefined;
  if ((attempt?.failures ?? 0) >= 5) {
    return c.json({ ok: false, error: '验证失败次数过多，请联系管理员重置密码' }, 429);
  }

  const row = sqlite.prepare('SELECT id, username, password_hash, token_version FROM users WHERE email = ?').get(email) as { id: number; username: string; password_hash: string; token_version: number } | undefined;
  if (!row || !(await verifyPassword(originalPassword, row.password_hash))) {
    // 累计失败次数
    const failures = (attempt?.failures ?? 0) + 1;
    sqlite.prepare(`INSERT INTO login_attempts (key, failures, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET failures=excluded.failures, updated_at=excluded.updated_at`)
      .run(attemptKey, failures, Date.now());
    audit(row?.id ?? null, 'operation', 'forgot_password_fail', `email=${email}`, ip);
    if (failures >= 5) return c.json({ ok: false, error: '验证失败 5 次，请联系管理员重置密码' }, 429);
    return c.json({ ok: false, error: '邮箱或原始密码不正确' }, 401);
  }

  const hash = await hashPassword(newPassword);
  sqlite.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, must_change_password = 0, updated_at = ? WHERE id = ?')
    .run(hash, Date.now(), row.id);
  // 清除找回失败计数 + 该账号的登录锁定（重置密码后应能立即登录，不必等 15 分钟）
  sqlite.prepare('DELETE FROM login_attempts WHERE key = ?').run(attemptKey);
  sqlite.prepare('DELETE FROM login_attempts WHERE key = ?').run(`login:${row.username.toLowerCase()}`);
  audit(row.id, 'operation', 'forgot_password_ok', '', ip);
  return c.json({ ok: true, message: '密码已重置，请重新登录', requireRelogin: true });
});

/** 修改昵称（V4-T15 用户中心） */
authRoute.post('/auth/nickname', requireAuth, async (c) => {
  const me = currentUser(c);
  if (!me) return c.json({ ok: false, error: '请先登录' }, 401);
  const body = await c.req.json().catch(() => ({})) as { nickname?: string };
  const nickname = String(body.nickname ?? '').trim().slice(0, 20);
  sqlite.prepare('UPDATE users SET nickname = ?, updated_at = ? WHERE id = ?').run(nickname, Date.now(), me.id);
  return c.json({ ok: true, nickname });
});

/** 确保默认管理员存在（供启动/测试调用） */
authRoute.post('/auth/_bootstrap-admin', async (c) => {
  // 仅当无任何用户时可初始化，防止被利用创建 admin
  const count = (sqlite.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  if (count > 0) return c.json({ ok: false, error: '用户表非空，不允许初始化' }, 403);
  return c.json({ ok: true, ...await ensureDefaultAdmin() });
});
