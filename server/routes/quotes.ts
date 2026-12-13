/**
 * 实时行情路由（V3-T1/T2）。
 * - GET /api/quotes          nodeId -> changePercent（带缓存降频）
 * - GET /api/quotes/status   各源健康状态 + 刷新频率
 * - POST /api/quotes/refresh 强制刷新（跳过缓存）
 * - GET /api/quotes/config   获取刷新频率
 * - PUT /api/quotes/config   调整刷新频率（5/30/60s，用户级覆盖）
 */
import { Hono } from 'hono';
import { getQuoteService } from '../datasource/QuoteService';

export const quotesRoute = new Hono();

quotesRoute.get('/quotes', async (c) => {
  const svc = getQuoteService();
  const quotes = await svc.getQuotes();
  return c.json({
    quotes,
    status: svc.getOverallStatus(),
    timestamp: Date.now(),
  });
});

quotesRoute.post('/quotes/refresh', async (c) => {
  const svc = getQuoteService();
  const quotes = await svc.getQuotes(true);
  return c.json({
    quotes,
    status: svc.getOverallStatus(),
    timestamp: Date.now(),
  });
});

quotesRoute.get('/quotes/status', (c) => {
  const svc = getQuoteService();
  return c.json({
    status: svc.getOverallStatus(),
    sources: svc.getSourceHealth(),
    refreshIntervalMs: svc.getRefreshInterval(),
  });
});

quotesRoute.get('/quotes/config', (c) => {
  return c.json({ refreshIntervalMs: getQuoteService().getRefreshInterval() });
});

quotesRoute.put('/quotes/config', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const ms = Number(body.refreshIntervalMs);
  if (![5_000, 30_000, 60_000].includes(ms)) {
    return c.json({ ok: false, error: 'refreshIntervalMs 必须是 5000/30000/60000' }, 400);
  }
  const svc = getQuoteService();
  svc.setRefreshInterval(ms);
  return c.json({ ok: true, refreshIntervalMs: svc.getRefreshInterval() });
});
