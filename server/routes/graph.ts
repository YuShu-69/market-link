/**
 * /api/graph/custom — 自定义图数据持久化 + 回撤/清除
 * - POST   保存一次 AI 应用产生的变更（新增节点/边快照 + 涨跌幅修改快照）
 * - GET    拉取当前所有变更记录（前端据此重放自定义节点/边）
 * - POST   /rollback  回撤：删除指定记录及其之后的记录，回到该记录之前
 * - DELETE /:id       清除：删除某条变更记录对应的自定义节点/边
 */
import { Hono } from 'hono';
import { db, sqlite } from '../db/client';
import { graphChanges } from '../db/schema';
import { desc, eq, gt, gte, and, sql } from 'drizzle-orm';
import { resolveOwnerId } from '../middleware/owner';
import type { MarketNode, MarketEdge } from '../../src/types';

export const graphRoute = new Hono();

export interface ChangePayload {
  summary?: string;
  source?: string;
  addedNodes?: MarketNode[];
  addedEdges?: MarketEdge[];
  modifiedNodes?: Array<{ id: string; before: number; after: number }>;
  analysis?: unknown;
}

function toRecord(row: typeof graphChanges.$inferSelect) {
  return {
    id: row.id,
    createdAt: row.createdAt,
    summary: row.summary,
    source: row.source,
    addedNodes: JSON.parse(row.addedNodes) as MarketNode[],
    addedEdges: JSON.parse(row.addedEdges) as MarketEdge[],
    modifiedNodes: JSON.parse(row.modifiedNodes) as Array<{ id: string; before: number; after: number }>,
    analysis: JSON.parse(row.analysis),
  };
}

/** 保存变更 */
graphRoute.post('/custom', async (c) => {
  let body: ChangePayload;
  try {
    body = await c.req.json<ChangePayload>();
  } catch {
    return c.json({ error: '请求体不是合法 JSON' }, 400);
  }
  const addedNodes = Array.isArray(body.addedNodes) ? body.addedNodes : [];
  const addedEdges = Array.isArray(body.addedEdges) ? body.addedEdges : [];
  const modifiedNodes = Array.isArray(body.modifiedNodes) ? body.modifiedNodes : [];
  const { userId } = await resolveOwnerId(c);
  const result = await db.insert(graphChanges).values({
    createdAt: Date.now(),
    summary: String(body.summary || '').slice(0, 300),
    source: String(body.source || 'ai').slice(0, 20),
    addedNodes: JSON.stringify(addedNodes),
    addedEdges: JSON.stringify(addedEdges),
    modifiedNodes: JSON.stringify(modifiedNodes),
    analysis: JSON.stringify(body.analysis || {}),
    userId,
  }).returning();
  return c.json({ ok: true, change: toRecord(result[0]) }, 201);
});

/** 拉取当前归属人的变更记录（按时间倒序，V4-T5 数据隔离） */
graphRoute.get('/custom', async (c) => {
  const { userId } = await resolveOwnerId(c);
  const rows = await db.select().from(graphChanges)
    .where(eq(graphChanges.userId, userId))
    .orderBy(desc(graphChanges.id));
  return c.json({ changes: rows.map(toRecord) });
});

/** 回撤：删除指定 id 及其之后的所有记录 */
graphRoute.post('/custom/rollback', async (c) => {
  let body: { id?: number };
  try {
    body = await c.req.json<{ id?: number }>();
  } catch {
    return c.json({ error: '请求体不是合法 JSON' }, 400);
  }
  if (typeof body.id !== 'number') return c.json({ error: '需提供 id' }, 400);
  const { userId } = await resolveOwnerId(c);
  const removed = await db.delete(graphChanges)
    .where(and(eq(graphChanges.userId, userId), gte(graphChanges.id, body.id)))
    .returning({ id: graphChanges.id });
  const remaining = await db.select().from(graphChanges)
    .where(eq(graphChanges.userId, userId)).orderBy(desc(graphChanges.id));
  return c.json({ ok: true, removedIds: removed.map((r) => r.id), remaining: remaining.map(toRecord) });
});

/** 清除：删除单条变更记录（仅本人） */
graphRoute.delete('/custom/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id)) return c.json({ error: 'id 非法' }, 400);
  const { userId } = await resolveOwnerId(c);
  await db.delete(graphChanges).where(and(eq(graphChanges.userId, userId), eq(graphChanges.id, id)));
  const remaining = await db.select().from(graphChanges)
    .where(eq(graphChanges.userId, userId)).orderBy(desc(graphChanges.id));
  return c.json({ ok: true, removedId: id, remaining: remaining.map(toRecord) });
});

/** 清空当前归属人的自定义数据（重置入口） */
graphRoute.delete('/custom', async (c) => {
  const { userId } = await resolveOwnerId(c);
  sqlite.prepare('DELETE FROM graph_changes WHERE user_id = ?').run(userId);
  sqlite.prepare('DELETE FROM analysis_logs WHERE user_id = ?').run(userId);
  return c.json({ ok: true });
});
