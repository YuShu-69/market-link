/**
 * MarketLink V2 后端入口（Hono）。
 * 职责：LLM 代理、URL 抓取、OCR 预留、数据持久化、回撤/清除、日志、功能开关/用户占位。
 * 启动：pnpm server   （或 npx tsx server/index.ts）
 */
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import fs from 'node:fs';
import path from 'node:path';
import { initDb, migrateOwnerAttribution } from './db/client';
import { analyzeRoute } from './routes/analyze';
import { graphRoute } from './routes/graph';
import { logsRoute } from './routes/logs';
import { reservedRoute } from './routes/features';
import { quotesRoute } from './routes/quotes';
import { historyWeightsRoute } from './routes/historyWeights';
import { adminConfigRoute } from './routes/adminConfig';
import { authRoute } from './routes/auth';
import { memberRoute } from './routes/member';
import { adminOpsRoute } from './routes/adminOps';
import { ensureDefaultAdmin } from './auth/bootstrap';
import { startMembershipScheduler } from './services/membershipScheduler';
import { registerRecalcHandler } from './engine/configService';
import { recompute, refreshHistory } from './engine/correlationService';
import { getProvider } from './llm/providers';
import { getQuoteService } from './datasource/QuoteService';
import { startHistoryScheduler } from './engine/historyScheduler';

initDb();
// V4-T1：初始化默认管理员（异步，失败不阻断启动但明确告警）
ensureDefaultAdmin()
  .then(() => { migrateOwnerAttribution(); }) // admin 就绪后把 NULL 归属数据迁给它（首次启动时序）
  .catch((err) => console.warn('[bootstrap] 默认管理员初始化失败:', err instanceof Error ? err.message : err));
// V3-T10：相关性参数（窗口/阈值/回溯）变更时自动重算矩阵
registerRecalcHandler((window, threshold, days) => {
  // 回溯天数变化需重新拉历史；异步执行不阻塞配置接口
  refreshHistory(days)
    .then(() => { const r = recompute(window, threshold); console.log(`[config] 参数变更触发重算: ${r.pairs} 对 (window=${window}, threshold=${threshold}, days=${days})`); })
    .catch((err) => console.warn('[config] 重算失败:', err instanceof Error ? err.message : err));
});
startHistoryScheduler();
startMembershipScheduler();

const app = new Hono();

app.use('/api/*', cors({
  origin: ['http://localhost:5173', 'http://localhost:5174', '*'],
  allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type'],
}));

app.get('/api/health', (c) => {
  return c.json({
    ok: true,
    service: 'market-link-server',
    provider: getProvider().id,
    quotes: {
      status: getQuoteService().getOverallStatus(),
      sources: getQuoteService().getSourceHealth(),
    },
    time: new Date().toISOString(),
  });
});

app.route('/api', authRoute);
app.route('/api', memberRoute);
app.route('/api', adminOpsRoute);
app.route('/api', analyzeRoute);
app.route('/api/graph', graphRoute);
app.route('/api', logsRoute);
app.route('/api', reservedRoute);
app.route('/api', quotesRoute);
app.route('/api', historyWeightsRoute);
app.route('/api', adminConfigRoute);

// 生产单端口部署：由同一 Hono 服务托管前端构建产物（dist/），/api 同源无需跨域。
// 静态资源目录可用 STATIC_DIR 覆盖；dist 不存在时（纯后端开发）自动跳过。
const staticDir = path.resolve(process.env.STATIC_DIR || path.join(process.cwd(), 'dist'));
const indexHtml = path.join(staticDir, 'index.html');
if (fs.existsSync(indexHtml)) {
  // 根路径显式返回前端首页（serveStatic 对目录根的处理在不同版本有差异，显式兜底）
  app.get('/', (c) => c.body(fs.readFileSync(indexHtml, 'utf8'), 200, { 'Content-Type': 'text/html; charset=utf-8' }));
  app.use('/*', serveStatic({ root: staticDir }));
  // SPA 回退：非 /api 且非静态文件的 GET 请求返回 index.html
  app.get('*', (c) => {
    const p = c.req.path;
    if (p.startsWith('/api/') || p.includes('.')) return c.notFound();
    return c.body(fs.readFileSync(indexHtml, 'utf8'), 200, { 'Content-Type': 'text/html; charset=utf-8' });
  });
  console.log(`[server] static assets served from ${staticDir}`);
} else {
  app.get('/', (c) => c.json({ ok: true, message: 'MarketLink V2 API', docs: '/api/health' }));
  console.warn(`[server] dist/index.html not found (${staticDir}) — API-only mode`);
}

const port = Number(process.env.PORT) || 3001;
serve({ fetch: app.fetch, port }, () => {
  console.log(`[server] MarketLink V2 API listening on http://localhost:${port}`);
  console.log(`[server] LLM provider: ${getProvider().id}`);
});
