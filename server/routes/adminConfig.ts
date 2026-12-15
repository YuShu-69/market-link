/**
 * V3-T10 后台参数管理路由（V3 基础版，鉴权 V4 接入用户分级）。
 * - GET  /api/admin/config              全部参数 + 帮助元数据
 * - PUT  /api/admin/config              批量更新 { key: value }，相关性参数变更自动触发重算
 * - POST /api/admin/config/:key/reset   恢复单条默认值
 * - POST /api/admin/recalc              手动触发相关性矩阵重算
 */
import { Hono } from 'hono';
import { getAllConfig, updateConfig, resetConfig } from '../engine/configService';
import { recompute } from '../engine/correlationService';
import { requireRole } from '../middleware/auth';

export const adminConfigRoute = new Hono();

// V4-T3：后台接口全部仅管理员可访问（V3 裸奔问题修复）
adminConfigRoute.use('/admin/*', requireRole('admin'));

adminConfigRoute.get('/admin/config', (c) => {
  return c.json({
    items: getAllConfig(),
    note: '系统级参数管理员可调；用户级参数(α/刷新频率)为前端默认值，用户可在前端覆盖。鉴权将在 V4 接入。',
  });
});

adminConfigRoute.put('/admin/config', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return c.json({ ok: false, error: '请求体应为 { key: value } 对象' }, 400);
  }
  const results: Record<string, { ok: boolean; error?: string; recalcTriggered?: boolean }> = {};
  let hasError = false;
  for (const [key, value] of Object.entries(body)) {
    const r = updateConfig(key, value);
    results[key] = { ok: r.ok, error: r.error, recalcTriggered: r.recalcTriggered };
    if (!r.ok) hasError = true;
  }
  return c.json(
    { ok: !hasError, results, items: getAllConfig() },
    hasError ? 400 : 200,
  );
});

adminConfigRoute.post('/admin/config/:key/reset', (c) => {
  const r = resetConfig(c.req.param('key'));
  return c.json({ ...r, items: getAllConfig() }, r.ok ? 200 : 400);
});

adminConfigRoute.post('/admin/recalc', (c) => {
  const window = Math.min(120, Math.max(20, Number(c.req.query('window') ?? 60)));
  const threshold = Math.min(0.9, Math.max(0.1, Number(c.req.query('threshold') ?? 0.3)));
  const result = recompute(window, threshold);
  return c.json({ ok: true, ...result, window, threshold });
});
