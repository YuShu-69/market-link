/**
 * 预留接口（V2 仅定义，逻辑落地见 V4 产品化阶段）：
 * - POST /api/ocr         图片 OCR — V2.1 实现，当前返回「暂未开放」
 * - GET  /api/features    功能开关查询
 * - GET  /api/me          用户体系占位
 */
import { Hono } from 'hono';
import { db } from '../db/client';
import { features } from '../db/schema';

export const reservedRoute = new Hono();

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
