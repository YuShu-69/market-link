import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

/**
 * 变更记录回撤/清除逻辑测试。
 * 用独立临时 SQLite 文件，避免污染开发数据。
 * 动态 import 确保在 DATABASE_URL 设置后再加载 client。
 */
let dbMod: typeof import('./client');
let schemaMod: typeof import('./schema');
let tmpDir: string;

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-test-'));
  process.env.DATABASE_URL = path.join(tmpDir, 'test.db');
  dbMod = await import('./client');
  schemaMod = await import('./schema');
  dbMod.initDb();
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  delete process.env.DATABASE_URL;
});

function addChange(summary: string) {
  return dbMod.db.insert(schemaMod.graphChanges).values({
    createdAt: Date.now(),
    summary,
    source: 'ai',
    addedNodes: JSON.stringify([{ id: `node_${summary}`, name: summary, category: 'sector', region: 'cn', changePercent: 0, isBuiltin: false }]),
    addedEdges: '[]',
    modifiedNodes: '[]',
    analysis: '{}',
  }).returning();
}

describe('变更记录回撤/清除', () => {
  it('保存并拉取变更记录', async () => {
    await addChange('a');
    await addChange('b');
    const rows = await dbMod.db.select().from(schemaMod.graphChanges);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0].summary).toBe('a');
  });

  it('回撤：删除指定 id 及之后的记录', async () => {
    const before = await dbMod.db.select().from(schemaMod.graphChanges);
    expect(before.length).toBeGreaterThanOrEqual(2);
    const targetId = before[1].id;
    await dbMod.db.delete(schemaMod.graphChanges).where(
      // 用 gte
      (await import('drizzle-orm')).gte(schemaMod.graphChanges.id, targetId),
    );
    const after = await dbMod.db.select().from(schemaMod.graphChanges);
    expect(after.length).toBe(1);
    expect(after[0].summary).toBe('a');
  });

  it('清除单条记录', async () => {
    const rows = await dbMod.db.select().from(schemaMod.graphChanges);
    const { eq } = await import('drizzle-orm');
    await dbMod.db.delete(schemaMod.graphChanges).where(eq(schemaMod.graphChanges.id, rows[0].id));
    const after = await dbMod.db.select().from(schemaMod.graphChanges);
    expect(after.length).toBe(0);
  });

  it('features 初始化含 ai_analysis 与 ocr', async () => {
    const rows = await dbMod.db.select().from(schemaMod.features);
    const map = Object.fromEntries(rows.map((r) => [r.key, !!r.enabled]));
    expect(map.ai_analysis).toBe(true);
    expect(map.ocr).toBe(false);
  });
});
