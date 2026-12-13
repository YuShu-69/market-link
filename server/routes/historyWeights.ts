/**
 * V3-T4/T5 路由：
 * - GET  /api/history/stats       历史数据统计
 * - GET  /api/history/:nodeId     按节点查询日线（?limit=250）
 * - POST /api/history/refresh     拉取历史入库（?days=250）
 * - GET  /api/weights             相关性矩阵（?window=60）
 * - POST /api/weights/recompute   重算矩阵（?window=60&threshold=0.3）
 */
import { Hono } from 'hono';
import { sqlite } from '../db/client';
import { refreshHistory, recompute, getMatrix, historyStats } from '../engine/correlationService';

export const historyWeightsRoute = new Hono();

historyWeightsRoute.get('/history/stats', (c) => {
  return c.json(historyStats());
});

historyWeightsRoute.get('/history/:nodeId', (c) => {
  const nodeId = c.req.param('nodeId');
  const limit = Math.min(500, Math.max(1, Number(c.req.query('limit') ?? 250)));
  const rows = sqlite.prepare(
    'SELECT date, close FROM history WHERE node_id = ? ORDER BY date DESC LIMIT ?',
  ).all(nodeId, limit) as Array<{ date: string; close: number }>;
  return c.json({
    nodeId,
    bars: rows.map((r) => ({ date: r.date, close: Number(r.close) })).reverse(),
  });
});

historyWeightsRoute.post('/history/refresh', async (c) => {
  const days = Math.min(500, Math.max(60, Number(c.req.query('days') ?? 250)));
  const result = await refreshHistory(days);
  return c.json({ ok: true, ...result, ...historyStats() });
});

historyWeightsRoute.get('/weights', (c) => {
  const window = Math.min(120, Math.max(20, Number(c.req.query('window') ?? 60)));
  return c.json({ window, pairs: getMatrix(window) });
});

historyWeightsRoute.post('/weights/recompute', (c) => {
  const window = Math.min(120, Math.max(20, Number(c.req.query('window') ?? 60)));
  const threshold = Math.min(0.9, Math.max(0.1, Number(c.req.query('threshold') ?? 0.3)));
  const result = recompute(window, threshold);
  return c.json({ ok: true, ...result, window, threshold, pairs: getMatrix(window) });
});
