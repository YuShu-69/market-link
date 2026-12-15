/**
 * /api/analysis/logs — 分析日志（云端）
 * - GET    查询历史分析记录（含修正前后对比）
 * - POST   前端上报一次分析日志（输入、原始输出、修正、应用结果）
 */
import { Hono } from 'hono';
import { db } from '../db/client';
import { analysisLogs } from '../db/schema';
import { desc, eq, and } from 'drizzle-orm';
import { resolveOwnerId } from '../middleware/owner';

export const logsRoute = new Hono();

export interface LogPayload {
  inputType: 'text' | 'url';
  inputContent: string;
  rawResult: unknown;
  revisedResult?: unknown;
  applied?: boolean;
  changeId?: number | null;
  model?: string;
  durationMs?: number;
}

function toRecord(row: typeof analysisLogs.$inferSelect) {
  return {
    id: row.id,
    createdAt: row.createdAt,
    inputType: row.inputType,
    inputContent: row.inputContent,
    rawResult: JSON.parse(row.rawResult),
    revisedResult: JSON.parse(row.revisedResult),
    applied: !!row.applied,
    changeId: row.changeId,
    model: row.model,
    durationMs: row.durationMs,
  };
}

/** 查询历史（文档路径 /analysis/logs，兼容 /logs） */
const listHandler = async (c: import('hono').Context) => {
  const limit = Math.min(Number(c.req.query('limit')) || 50, 200);
  const { userId } = await resolveOwnerId(c);
  const rows = await db.select().from(analysisLogs)
    .where(eq(analysisLogs.userId, userId))
    .orderBy(desc(analysisLogs.id)).limit(limit);
  return c.json({ logs: rows.map(toRecord) });
};
logsRoute.get('/analysis/logs', listHandler);
logsRoute.get('/logs', listHandler);

/** 上报日志（文档路径 /analysis/logs，兼容 /logs） */
const createHandler = async (c: import('hono').Context) => {
  let body: LogPayload;
  try {
    body = await c.req.json<LogPayload>();
  } catch {
    return c.json({ error: '请求体不是合法 JSON' }, 400);
  }
  if (body.inputType !== 'text' && body.inputType !== 'url') return c.json({ error: 'inputType 非法' }, 400);
  const { userId } = await resolveOwnerId(c);
  const result = await db.insert(analysisLogs).values({
    createdAt: Date.now(),
    inputType: body.inputType,
    inputContent: String(body.inputContent || '').slice(0, 4000),
    rawResult: JSON.stringify(body.rawResult || {}),
    revisedResult: JSON.stringify(body.revisedResult || body.rawResult || {}),
    applied: body.applied ? 1 : 0,
    changeId: body.changeId ?? null,
    model: String(body.model || ''),
    durationMs: Number(body.durationMs) || 0,
    userId,
  }).returning();
  return c.json({ ok: true, log: toRecord(result[0]) }, 201);
};
logsRoute.post('/analysis/logs', createHandler);
logsRoute.post('/logs', createHandler);

/** 单条日志详情（修正前后对比） */
const detailHandler = async (c: import('hono').Context) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id)) return c.json({ error: 'id 非法' }, 400);
  const { userId } = await resolveOwnerId(c);
  const rows = await db.select().from(analysisLogs)
    .where(and(eq(analysisLogs.id, id), eq(analysisLogs.userId, userId))).limit(1);
  if (!rows.length) return c.json({ error: '未找到' }, 404);
  return c.json({ log: toRecord(rows[0]) });
};
logsRoute.get('/logs/:id', detailHandler);
logsRoute.get('/analysis/logs/:id', detailHandler);
