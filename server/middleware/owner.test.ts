import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

/**
 * T5 数据隔离归属测试：验证 owner 管理员 id 解析 + 按 user_id 过滤的 SQL 行为。
 */
let tmpDir: string;
let client: typeof import('../db/client');
let owner: typeof import('./owner');

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-owner-'));
  process.env.DATABASE_URL = path.join(tmpDir, 'test.db');
  client = await import('../db/client');
  client.initDb();
  owner = await import('./owner');
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  delete process.env.DATABASE_URL;
});

describe('数据归属隔离', () => {
  it('初始管理员 id 可解析', () => {
    // initDb 不创建管理员（bootstrap 负责），无管理员时回退 1
    const id = owner.getOwnerAdminId();
    expect(Number.isInteger(id)).toBe(true);
    expect(id).toBeGreaterThanOrEqual(1);
  });

  it('按 user_id 过滤：A 用户看不到 B 用户数据', () => {
    const now = Date.now();
    // 造两个用户归属的变更记录
    client.sqlite.prepare(`INSERT INTO graph_changes (created_at, summary, source, user_id) VALUES (?, 'A的记录', 'ai', 1)`).run(now);
    client.sqlite.prepare(`INSERT INTO graph_changes (created_at, summary, source, user_id) VALUES (?, 'B的记录', 'ai', 2)`).run(now);
    const aRows = client.sqlite.prepare('SELECT summary FROM graph_changes WHERE user_id = 1').all() as Array<{ summary: string }>;
    const bRows = client.sqlite.prepare('SELECT summary FROM graph_changes WHERE user_id = 2').all() as Array<{ summary: string }>;
    expect(aRows.every((r) => r.summary === 'A的记录')).toBe(true);
    expect(bRows.every((r) => r.summary === 'B的记录')).toBe(true);
    expect(aRows.some((r) => r.summary === 'B的记录')).toBe(false);
  });

  it('归属迁移：NULL 记录归到管理员', () => {
    client.sqlite.prepare('INSERT INTO users (username, email, password_hash, role, created_at, updated_at) VALUES (?,?,?,?,?,?)')
      .run('admin', 'admin@x.com', 'hash', 'admin', Date.now(), Date.now());
    owner.invalidateAdminId();
    const adminId = owner.getOwnerAdminId();
    client.sqlite.prepare('INSERT INTO graph_changes (created_at, summary) VALUES (?, ?)').run(Date.now(), '历史无主');
    client.migrateOwnerAttribution();
    const row = client.sqlite.prepare("SELECT user_id FROM graph_changes WHERE summary='历史无主'").get() as { user_id: number };
    expect(row.user_id).toBe(adminId);
  });
});
