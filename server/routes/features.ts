/**
 * 预留接口（V2 仅定义，逻辑落地见 V4 产品化阶段）：
 * - POST /api/ocr         图片 OCR — V2.1 实现，当前返回「暂未开放」
 * - GET  /api/features    功能开关查询
 * - GET  /api/me          用户体系占位
 */
import { Hono } from 'hono';
import { db, sqlite } from '../db/client';
import { features } from '../db/schema';
import { resolveAuthUser } from '../middleware/auth';

export const reservedRoute = new Hono();

/** V4-T20：轻量访问埋点（PV/UV）。前端每次打开应用调用一次；UV 按 ip+用户按天在看板去重。 */
reservedRoute.post('/visit', async (c) => {
  const path = String(c.req.header('referer') || '/').slice(0, 200);
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || '';
  const user = await resolveAuthUser(c);
  sqlite.prepare('INSERT INTO visits (path, ip, user_id, created_at) VALUES (?, ?, ?, ?)')
    .run(path, ip, user ? user.id : null, Date.now());
  return c.json({ ok: true });
});

reservedRoute.post('/ocr', (c) => {
  return c.json({ available: false, message: '图片 OCR 将在 V2.1 开放，当前仅支持文本与 URL。' });
});

reservedRoute.get('/features', async (c) => {
  const rows = await db.select().from(features);
  const map: Record<string, boolean> = {};
  for (const r of rows) map[r.key] = !!r.enabled;
  return c.json({ features: map });
});

reservedRoute.get('/me', (c) => {
  // V4 落地注册登录与鉴权，V2 仅占位
  return c.json({ authenticated: false, user: null, note: '用户体系将在产品化阶段（V4）开放。' });
});

/** 公开：站点法律信息（页脚版权 + 备案号），管理员后台可改，即时生效 */
reservedRoute.get('/site/info', (c) => {
  const read = (key: string, fallback: string): string => {
    try {
      const row = sqlite.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as { value: string } | undefined;
      return row?.value || fallback;
    } catch { return fallback; }
  };
  return c.json({
    ok: true,
    copyright: read('site_copyright', '© 2026 夜楚阁网络科技 版权所有'),
    icp: read('site_icp', ''),
    icpLink: read('site_icp_link', 'https://beian.miit.gov.cn'),
  });
});
