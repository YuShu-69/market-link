/**
 * 管理员运营路由（V4-T16~T22）。全部 requireRole('admin')。
 *
 * - 用户管理：列表/搜索/封禁解封/改密/调整等级（封禁递增 tokenVersion 立即失效）
 * - 卡密管理：批量生成/导入/作废/统计 + 手动开通会员
 * - 功能开关：各功能总开关
 * - API Key：系统 Key（DeepSeek/OCR）AES 加密存储，不明文回传
 * - 公告：发布/编辑/删除
 * - 数据看板：用户/会员/活跃/AI次数/PV/UV + 时间维度
 * - 日志：登录/操作/AI 查询
 * - 支付预留：payment_orders 下单/回调占位
 */
import { Hono } from 'hono';
import { sqlite } from '../db/client';
import { requireRole, currentUser } from '../middleware/auth';
import { hashPassword, encryptSecret } from '../auth/crypto';
import { generateCardCode, grantMembership, revokeMembership, MEMBER_PLANS } from '../services/membership';
import { invalidateConfigCache } from '../engine/configService';
import { invalidateFeatureFlags } from '../engine/featureFlags';

export const adminOpsRoute = new Hono();
adminOpsRoute.use('/admin/*', requireRole('admin'));

/**
 * 审计中间件（架构 §7：后台所有操作记入操作日志）。
 * 对所有写操作（POST/PUT/DELETE）自动记一条 operation 日志，含操作人、路径、IP。
 * 注册在 requireRole 之后，因此只有鉴权通过的管理员操作才记录。
 */
adminOpsRoute.use('/admin/*', async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
  await next(); // 先执行，记录成功/失败状态
  try {
    const admin = currentUser(c);
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || '';
    const detail = `${method} ${new URL(c.req.url).pathname} -> ${c.res.status}`;
    sqlite.prepare('INSERT INTO logs (user_id, type, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(admin?.id ?? null, 'operation', 'admin_action', detail, ip, Date.now());
  } catch { /* 审计失败不阻断业务 */ }
});

/**
 * 解析封禁标记（封禁/解封共用）。
 * 前端把 banned 放在 JSON body；兼容 query 供脚本调用。
 * 关键：显式 false / 'false' / 0 / '0' 必须判定为解封，不能回退到默认 true——
 * 否则解封请求会被当成封禁，导致「能封不能解」。
 */
export function parseBanFlag(bodyValue: unknown, queryValue: string | undefined): boolean {
  const raw = bodyValue !== undefined ? bodyValue : queryValue;
  if (raw === undefined || raw === null || raw === '') return true; // 无参兼容旧脚本：默认封禁
  return raw === true || raw === 1 ||
    (typeof raw === 'string' && (raw === 'true' || raw === '1' || raw.toLowerCase() === 'true'));
}

/** 脱敏用户视图 */
function userView(row: Record<string, unknown>) {
  const email = String(row.email ?? '');
  const at = email.indexOf('@');
  return {
    id: Number(row.id), username: String(row.username),
    emailMasked: at > 4 ? email.slice(0, 4) + '***' + email.slice(at) : '***',
    role: String(row.role), status: String(row.status),
    nickname: String(row.nickname ?? ''),
    lastLoginAt: row.last_login_at ? Number(row.last_login_at) : null,
    createdAt: Number(row.created_at),
  };
}

// ===== T16 用户管理 =====
adminOpsRoute.get('/admin/users', (c) => {
  const q = String(c.req.query('q') ?? '').trim();
  const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 50)));
  const rows = q
    ? sqlite.prepare('SELECT * FROM users WHERE username LIKE ? OR email LIKE ? ORDER BY id DESC LIMIT ?').all(`%${q}%`, `%${q}%`, limit)
    : sqlite.prepare('SELECT * FROM users ORDER BY id DESC LIMIT ?').all(limit);
  const total = (sqlite.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  return c.json({ ok: true, total, users: (rows as Record<string, unknown>[]).map(userView) });
});

adminOpsRoute.post('/admin/users/:id/ban', async (c) => {
  const id = Number(c.req.param('id'));
  // 前端把 banned 放在 JSON body；兼容 query 供脚本/其他调用方使用。
  // 关键：解封时 body.banned=false 必须被识别，否则回退默认 '1' 会导致"越解越封"。
  const body = await c.req.json().catch(() => ({})) as { banned?: unknown };
  const banned = parseBanFlag(body.banned, c.req.query('banned'));
  // 封禁/解封都递增 tokenVersion：确保封禁期间的旧 token 彻底失效，解封后需重新登录
  const r = sqlite.prepare('UPDATE users SET status=?, token_version=token_version+1, updated_at=? WHERE id=?')
    .run(banned ? 'banned' : 'active', Date.now(), id);
  if (r.changes === 0) return c.json({ ok: false, error: '用户不存在' }, 404);
  return c.json({ ok: true, status: banned ? 'banned' : 'active' });
});

adminOpsRoute.post('/admin/users/:id/password', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({})) as { password?: string };
  const password = String(body.password ?? '');
  if (password.length < 6 || password.length > 72) return c.json({ ok: false, error: '密码长度 6-72 位' }, 400);
  const hash = await hashPassword(password);
  const r = sqlite.prepare('UPDATE users SET password_hash=?, token_version=token_version+1, updated_at=? WHERE id=?')
    .run(hash, Date.now(), id);
  if (r.changes === 0) return c.json({ ok: false, error: '用户不存在' }, 404);
  return c.json({ ok: true, note: '密码已重置，旧 token 已失效' });
});

adminOpsRoute.post('/admin/users/:id/role', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({})) as { role?: string; days?: number };
  const role = String(body.role ?? '');
  if (!['user', 'member', 'admin'].includes(role)) return c.json({ ok: false, error: '角色须为 user/member/admin' }, 400);

  const exists = sqlite.prepare('SELECT id FROM users WHERE id=?').get(id);
  if (!exists) return c.json({ ok: false, error: '用户不存在' }, 404);

  if (role === 'member') {
    // 设为会员：可指定天数（默认 30 天），复用 grantMembership 做叠加与到期计算
    const days = body.days ? Math.min(3650, Math.max(1, Number(body.days))) : 30;
    const result = grantMembership(id, 'month', days);
    if (!result.ok) return c.json(result, 400);
    return c.json({ ok: true, role, daysAdded: days, newExpiresAt: result.newExpiresAt });
  }

  // 取消会员（改为 user 或 admin）：同步删除会员记录，避免用户中心残留显示
  revokeMembership(id);
  const r = sqlite.prepare('UPDATE users SET role=?, updated_at=? WHERE id=?').run(role, Date.now(), id);
  if (r.changes === 0) return c.json({ ok: false, error: '用户不存在' }, 404);
  return c.json({ ok: true, role, note: '会员权益已同步取消' });
});

// ===== T17 卡密管理 + 手动开通会员 =====
adminOpsRoute.post('/admin/cards/generate', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { type?: string; count?: number; batchId?: string };
  const type = String(body.type ?? '');
  const count = Math.min(500, Math.max(1, Number(body.count ?? 10)));
  if (!(type in MEMBER_PLANS)) return c.json({ ok: false, error: '档位须为 month/quarter/year' }, 400);
  const batchId = String(body.batchId ?? `B${Date.now()}`);
  const now = Date.now();
  const codes: string[] = [];
  try {
    sqlite.exec('BEGIN IMMEDIATE');
    const insert = sqlite.prepare(`INSERT INTO cards (code, type, status, batch_id, created_by, created_at) VALUES (?, ?, 'unused', ?, ?, ?)`);
    for (let i = 0; i < count; i++) {
      // 生成不重复 code（唯一约束 + 碰撞重试）
      let code = generateCardCode();
      while (sqlite.prepare('SELECT id FROM cards WHERE code = ?').get(code)) code = generateCardCode();
      insert.run(code, type, batchId, null, now);
      codes.push(code);
    }
    sqlite.exec('COMMIT');
  } catch (err) {
    try { sqlite.exec('ROLLBACK'); } catch { /* ignore */ }
    return c.json({ ok: false, error: `生成失败：${err instanceof Error ? err.message : err}` }, 500);
  }
  return c.json({ ok: true, batchId, type, count, codes });
});

adminOpsRoute.post('/admin/cards/import', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { codes?: string[]; type?: string; batchId?: string };
  const type = String(body.type ?? '');
  if (!(type in MEMBER_PLANS)) return c.json({ ok: false, error: '档位须为 month/quarter/year' }, 400);
  const codes = Array.isArray(body.codes) ? body.codes.map((x) => String(x).trim().toUpperCase()).filter(Boolean) : [];
  if (codes.length === 0) return c.json({ ok: false, error: '卡密列表为空' }, 400);
  const batchId = String(body.batchId ?? `I${Date.now()}`);
  const now = Date.now();
  let imported = 0, skipped = 0;
  try {
    sqlite.exec('BEGIN IMMEDIATE');
    const insert = sqlite.prepare(`INSERT OR IGNORE INTO cards (code, type, status, batch_id, created_by, created_at) VALUES (?, ?, 'unused', ?, ?, ?)`);
    for (const code of codes) {
      const r = insert.run(code, type, batchId, null, now);
      if (r.changes === 1) imported++; else skipped++;
    }
    sqlite.exec('COMMIT');
  } catch (err) {
    try { sqlite.exec('ROLLBACK'); } catch { /* ignore */ }
    return c.json({ ok: false, error: `导入失败：${err instanceof Error ? err.message : err}` }, 500);
  }
  return c.json({ ok: true, imported, skipped, batchId });
});

adminOpsRoute.get('/admin/cards', (c) => {
  const status = String(c.req.query('status') ?? '');
  const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 50)));
  const rows = status
    ? sqlite.prepare('SELECT id, code, type, status, batch_id, used_by, used_at, created_at FROM cards WHERE status=? ORDER BY id DESC LIMIT ?').all(status, limit)
    : sqlite.prepare('SELECT id, code, type, status, batch_id, used_by, used_at, created_at FROM cards ORDER BY id DESC LIMIT ?').all(limit);
  const stats = sqlite.prepare(`SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status='unused' THEN 1 ELSE 0 END) AS unused,
      SUM(CASE WHEN status='used' THEN 1 ELSE 0 END) AS used,
      SUM(CASE WHEN status='void' THEN 1 ELSE 0 END) AS voided
    FROM cards`).get() as { total: number; unused: number; used: number; voided: number };
  return c.json({ ok: true, stats, cards: rows });
});

adminOpsRoute.post('/admin/cards/:id/void', (c) => {
  const id = Number(c.req.param('id'));
  const r = sqlite.prepare("UPDATE cards SET status='void' WHERE id=? AND status='unused'").run(id);
  if (r.changes === 0) return c.json({ ok: false, error: '卡密不存在或已使用/作废' }, 400);
  return c.json({ ok: true });
});

adminOpsRoute.post('/admin/memberships/grant', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { userId?: number; plan?: string; days?: number };
  const userId = Number(body.userId);
  if (!Number.isFinite(userId) || userId <= 0) return c.json({ ok: false, error: '无效的 userId' }, 400);
  const result = grantMembership(userId, String(body.plan ?? 'month'), body.days ? Number(body.days) : undefined);
  if (!result.ok) return c.json(result, 400);
  return c.json(result);
});

// ===== T18 功能开关 + API Key（AES 加密存储，不明文回传） =====
adminOpsRoute.put('/admin/features/:key', async (c) => {
  const key = String(c.req.param('key'));
  const body = await c.req.json().catch(() => ({})) as { enabled?: boolean };
  const enabled = body.enabled === true ? 1 : 0;
  const r = sqlite.prepare('UPDATE features SET enabled=? WHERE key=?').run(enabled, key);
  if (r.changes === 0) {
    // 不存在则创建
    sqlite.prepare('INSERT INTO features (key, enabled, description) VALUES (?, ?, ?)').run(key, enabled, '');
  }
  invalidateFeatureFlags(); // 即时生效，不等缓存 TTL
  return c.json({ ok: true, key, enabled: !!enabled });
});

adminOpsRoute.get('/admin/features', (c) => {
  const rows = sqlite.prepare('SELECT key, enabled, description FROM features ORDER BY key').all() as Array<{ key: string; enabled: number; description: string }>;
  return c.json({ ok: true, features: rows.map((r) => ({ key: r.key, enabled: !!r.enabled, description: r.description })) });
});

/** 系统 API Key 加密存储到 app_config（key 名 secret:*），读取只回传是否配置，不回传明文 */
adminOpsRoute.put('/admin/secret/:name', async (c) => {
  const name = String(c.req.param('name')); // llm | ocr
  if (!['llm', 'ocr'].includes(name)) return c.json({ ok: false, error: '仅支持 llm/ocr' }, 400);
  const body = await c.req.json().catch(() => ({})) as { value?: string };
  const value = String(body.value ?? '');
  if (!value) return c.json({ ok: false, error: 'Key 不能为空' }, 400);
  const encrypted = encryptSecret(value); // AES-256-GCM
  const key = `secret:${name}`;
  sqlite.prepare(`INSERT INTO app_config (key, value, category, label, description, default_value, unit, updated_at)
    VALUES (?, ?, 'secret', ?, ?, '', '', ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`)
    .run(key, encrypted, `${name.toUpperCase()} API Key（加密存储）`, '系统密钥，不明文回传', Date.now());
  return c.json({ ok: true, name, configured: true });
});

adminOpsRoute.get('/admin/secrets', (c) => {
  const rows = sqlite.prepare("SELECT key FROM app_config WHERE category='secret'").all() as Array<{ key: string }>;
  const configured: Record<string, boolean> = {};
  for (const r of rows) configured[r.key.replace('secret:', '')] = true;
  return c.json({ ok: true, configured });
});

// ===== 作者微信二维码上传（base64 data URL 存 app_config，前端购买页读取） =====
adminOpsRoute.put('/admin/qrcode', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { dataUrl?: string };
  const dataUrl = String(body.dataUrl ?? '');
  // 允许清空（回退内置默认）或合规图片 data URL（png/jpeg/webp/gif，限 1MB）
  const isEmpty = dataUrl === '';
  const validImage = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(dataUrl);
  if (!isEmpty && !validImage) return c.json({ ok: false, error: '二维码须为 PNG/JPEG/WEBP 图片' }, 400);
  if (dataUrl.length > 1_400_000) return c.json({ ok: false, error: '图片过大（上限约 1MB）' }, 400);
  const now = Date.now();
  sqlite.prepare(`INSERT INTO app_config (key, value, category, label, description, min_value, max_value, default_value, unit, updated_at)
    VALUES ('wechat_qrcode', ?, 'asset', '作者微信二维码', '', NULL, NULL, '', '', ?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`)
    .run(dataUrl, now);
  invalidateConfigCache();
  return c.json({ ok: true, configured: !isEmpty });
});

adminOpsRoute.get('/admin/qrcode', (c) => {
  const row = sqlite.prepare("SELECT value FROM app_config WHERE key='wechat_qrcode'").get() as { value: string } | undefined;
  const qrcode = row?.value || '';
  return c.json({ ok: true, qrcode: qrcode || '/wechat-qrcode.png', custom: !!qrcode });
});

// ===== T19 公告管理 =====
adminOpsRoute.get('/admin/announcements', (c) => {
  const rows = sqlite.prepare('SELECT * FROM announcements ORDER BY id DESC LIMIT 100').all();
  return c.json({ ok: true, announcements: rows });
});

adminOpsRoute.post('/admin/announcements', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { title?: string; content?: string; status?: string; category?: string; expiresAt?: number };
  const title = String(body.title ?? '').trim();
  const content = String(body.content ?? '').trim();
  if (!title || !content) return c.json({ ok: false, error: '标题和内容必填' }, 400);
  const status = body.status === 'published' ? 'published' : 'draft';
  const category = body.category === 'info' ? 'info' : 'important';
  const now = Date.now();
  sqlite.prepare(`INSERT INTO announcements (title, content, status, category, published_at, expires_at, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(title, content, status, category, status === 'published' ? now : null, body.expiresAt ?? null, null, now, now);
  return c.json({ ok: true });
});

adminOpsRoute.post('/admin/announcements/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => ({})) as { title?: string; content?: string; status?: string; category?: string };
  const existing = sqlite.prepare('SELECT * FROM announcements WHERE id=?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return c.json({ ok: false, error: '公告不存在' }, 404);
  const title = String(body.title ?? existing.title);
  const content = String(body.content ?? existing.content);
  const status = body.status ? (body.status === 'published' ? 'published' : 'draft') : String(existing.status);
  const category = body.category ? (body.category === 'info' ? 'info' : 'important') : String(existing.category ?? 'important');
  const publishedAt: number | null = status === 'published'
    ? (existing.published_at ? Number(existing.published_at) : Date.now())
    : null;
  sqlite.prepare('UPDATE announcements SET title=?, content=?, status=?, category=?, published_at=?, updated_at=? WHERE id=?')
    .run(title, content, status, category, publishedAt, Date.now(), id);
  return c.json({ ok: true });
});

adminOpsRoute.delete('/admin/announcements/:id', (c) => {
  const id = Number(c.req.param('id'));
  const r = sqlite.prepare('DELETE FROM announcements WHERE id=?').run(id);
  if (r.changes === 0) return c.json({ ok: false, error: '公告不存在' }, 404);
  return c.json({ ok: true });
});

// ===== T20 数据看板：累计 + 今日/7天/30天 + 趋势 =====
adminOpsRoute.get('/admin/dashboard', (c) => {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const since = (days: number | null) => days === null ? 0 : now - days * dayMs;

  const count = (sql: string, ...params: Array<number | string | null>) =>
    (sqlite.prepare(sql).get(...(params as never[])) as { n: number }).n;

  const overview = {
    users: count('SELECT COUNT(*) AS n FROM users'),
    members: count("SELECT COUNT(*) AS n FROM users WHERE role IN ('member','admin')"),
    aiCalls: count("SELECT COUNT(*) AS n FROM logs WHERE type='ai'"),
    pv: count('SELECT COUNT(*) AS n FROM visits'),
    uv: count('SELECT COUNT(DISTINCT ip) AS n FROM visits'),
  };

  const windowStats = (days: number | null) => {
    const s = since(days);
    return {
      activeUsers: count('SELECT COUNT(DISTINCT user_id) AS n FROM logs WHERE created_at >= ? AND user_id IS NOT NULL', s),
      aiCalls: count("SELECT COUNT(*) AS n FROM logs WHERE type='ai' AND created_at >= ?", s),
      pv: count('SELECT COUNT(*) AS n FROM visits WHERE created_at >= ?', s),
      uv: count('SELECT COUNT(DISTINCT ip) AS n FROM visits WHERE created_at >= ?', s),
      newUsers: count('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', s),
    };
  };

  // 近 7 天每日趋势（AI 调用）
  const trend: Array<{ date: string; ai: number; pv: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const start = new Date(now - i * dayMs); start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + dayMs);
    const d = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    trend.push({
      date: d,
      ai: count("SELECT COUNT(*) AS n FROM logs WHERE type='ai' AND created_at >= ? AND created_at < ?", start.getTime(), end.getTime()),
      pv: count('SELECT COUNT(*) AS n FROM visits WHERE created_at >= ? AND created_at < ?', start.getTime(), end.getTime()),
    });
  }

  // 板块热度：从 AI 变更记录的 added_nodes / modified_nodes（JSON 数组）统计节点被改动频次
  const nodeFreq = new Map<string, number>();
  try {
    const changes = sqlite.prepare('SELECT added_nodes, modified_nodes FROM graph_changes').all() as Array<{ added_nodes: string; modified_nodes: string }>;
    for (const ch of changes) {
      for (const key of ['added_nodes', 'modified_nodes'] as const) {
        try {
          const arr = JSON.parse(ch[key]) as Array<{ id?: string }>;
          if (!Array.isArray(arr)) continue;
          for (const item of arr) {
            const id = String(item?.id ?? '').slice(0, 60);
            if (id) nodeFreq.set(id, (nodeFreq.get(id) ?? 0) + 1);
          }
        } catch { /* 单条 JSON 损坏跳过 */ }
      }
    }
  } catch { /* 统计失败不影响看板其他指标 */ }
  const topNodes = [...nodeFreq.entries()]
    .map(([node_id, n]) => ({ node_id, n }))
    .sort((a, b) => b.n - a.n).slice(0, 10);

  return c.json({
    ok: true,
    overview,
    today: windowStats(1), last7: windowStats(7), last30: windowStats(30),
    trend,
    topNodes,
  });
});

// ===== T21 日志查询 =====
adminOpsRoute.get('/admin/logs', (c) => {
  const type = String(c.req.query('type') ?? '');
  const limit = Math.min(200, Math.max(1, Number(c.req.query('limit') ?? 100)));
  const rows = type
    ? sqlite.prepare('SELECT * FROM logs WHERE type=? ORDER BY id DESC LIMIT ?').all(type, limit)
    : sqlite.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?').all(limit);
  return c.json({ ok: true, logs: rows });
});

// ===== T22 微信支付预留（下单/回调占位，不实接） =====
adminOpsRoute.post('/admin/payments/order', async (c) => {
  const body = await c.req.json().catch(() => ({})) as { userId?: number; plan?: string };
  const plan = String(body.plan ?? '');
  if (!(plan in MEMBER_PLANS)) return c.json({ ok: false, error: '未知档位' }, 400);
  const price = MEMBER_PLANS[plan].price;
  sqlite.prepare(`INSERT INTO payment_orders (user_id, plan, amount, status, channel, created_at) VALUES (?, ?, ?, 'pending', 'wechat', ?)`)
    .run(Number(body.userId ?? 0), plan, price, Date.now());
  return c.json({ ok: true, note: '支付接口为预留占位，尚未接入微信支付', plan, amount: price });
});

adminOpsRoute.post('/admin/payments/callback', (c) => {
  return c.json({ ok: true, note: '微信支付回调预留接口，未实际接入；不会开通会员' });
});
