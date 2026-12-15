/**
 * 会员路由（V4-T12/T13 用户侧）：
 * - GET  /api/member/me      我的会员信息
 * - POST /api/member/redeem  兑换卡密（事务+叠加）
 * 后台卡密管理见 adminOps.ts。
 */
import { Hono } from 'hono';
import { requireAuth, currentUser } from '../middleware/auth';
import { redeemCard, getMembership } from '../services/membership';
import { sqlite } from '../db/client';

export const memberRoute = new Hono();

/** 公开：会员购买信息（档位/价格/权益/联系微信）——价格后台可改，即时生效 */
memberRoute.get('/member/plans', (c) => {
  const getVal = (key: string, fallback: string): string => {
    try {
      const row = sqlite.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as { value: string } | undefined;
      return row?.value || fallback;
    } catch { return fallback; }
  };
  const benefits = [
    'AI 新闻分析无限次（注册用户限 3 次/天）',
    '自定义行情源（自带 API Key）',
    '全部脑图推演功能与 2D/3D 视图',
    '场景保存与历史追溯',
  ];
  return c.json({
    ok: true,
    plans: [
      { key: 'month', label: '月度会员', days: 30, price: Number(getVal('price_month', '29.9')), unit: '元/月' },
      { key: 'quarter', label: '季度会员', days: 90, price: Number(getVal('price_quarter', '59.9')), unit: '元/季' },
      { key: 'year', label: '年度会员', days: 365, price: Number(getVal('price_year', '199')), unit: '元/年' },
    ],
    benefits,
    contactWechat: getVal('contact_wechat', ''),
    // 二维码：后台上传的 base64 data URL，缺省回退到 public 内置图
    qrcode: getVal('wechat_qrcode', '') || '/wechat-qrcode.png',
    paymentNote: '在线支付功能正在接入中，当前请加作者微信购买卡密后在用户中心兑换。',
  });
});

/** 公开：已发布的公告（首页横幅 + 站内通知消费），按分类过滤，含有效期 */
memberRoute.get('/announcements', (c) => {
  const now = Date.now();
  const rows = sqlite.prepare(
    `SELECT id, title, content, category, published_at, expires_at
     FROM announcements
     WHERE status = 'published' AND published_at IS NOT NULL
       AND (expires_at IS NULL OR expires_at > ?)
     ORDER BY published_at DESC LIMIT 50`
  ).all(now) as Array<Record<string, unknown>>;
  return c.json({
    ok: true,
    announcements: rows.map((r) => ({
      id: Number(r.id),
      title: String(r.title),
      content: String(r.content),
      category: String(r.category) === 'info' ? 'info' : 'important',
      publishedAt: Number(r.published_at),
      expiresAt: r.expires_at ? Number(r.expires_at) : null,
    })),
  });
});

memberRoute.use('/member/*', requireAuth);

memberRoute.get('/member/me', (c) => {
  const me = currentUser(c);
  if (!me) return c.json({ ok: false, error: '请先登录' }, 401);
  return c.json({
    ok: true,
    role: me.role,
    membership: getMembership(me.id),
  });
});

/** V4-T14：用户私有通知（会员到期提醒等），供通知铃铛读取 */
memberRoute.get('/member/notices', (c) => {
  const me = currentUser(c);
  if (!me) return c.json({ ok: false, error: '请先登录' }, 401);
  const rows = sqlite.prepare(
    'SELECT id, title, content, read, created_at FROM user_notices WHERE user_id = ? ORDER BY id DESC LIMIT 50'
  ).all(me.id) as Array<Record<string, unknown>>;
  return c.json({
    ok: true,
    notices: rows.map((r) => ({
      id: Number(r.id), title: String(r.title), content: String(r.content),
      read: !!r.read, createdAt: Number(r.created_at),
    })),
  });
});

/** 标记私有通知已读（单个 id 或全部） */
memberRoute.post('/member/notices/read', async (c) => {
  const me = currentUser(c);
  if (!me) return c.json({ ok: false, error: '请先登录' }, 401);
  const body = await c.req.json().catch(() => ({})) as { id?: number; all?: boolean };
  if (body.all === true) {
    sqlite.prepare('UPDATE user_notices SET read=1 WHERE user_id=?').run(me.id);
  } else if (typeof body.id === 'number') {
    sqlite.prepare('UPDATE user_notices SET read=1 WHERE id=? AND user_id=?').run(body.id, me.id);
  } else {
    return c.json({ ok: false, error: '需提供 id 或 all' }, 400);
  }
  return c.json({ ok: true });
});

memberRoute.post('/member/redeem', async (c) => {
  const me = currentUser(c);
  if (!me) return c.json({ ok: false, error: '请先登录' }, 401);
  const body = await c.req.json().catch(() => ({})) as { code?: string };
  const code = String(body.code ?? '').trim();
  if (!code) return c.json({ ok: false, error: '请输入卡密' }, 400);

  const result = redeemCard(code, me.id);
  if (!result.ok) return c.json(result, 400);

  sqlite.prepare('INSERT INTO logs (user_id, type, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(me.id, 'operation', 'card_redeem', `code=${code.slice(0, 4)}**** plan=${result.plan}`, c.req.header('x-forwarded-for') ?? '', Date.now());
  return c.json({ ...result, membership: getMembership(me.id) });
});
