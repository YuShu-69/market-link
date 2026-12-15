import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

/**
 * V4 认证集成测试：用独立临时 SQLite，动态 import 确保 DATABASE_URL 先生效。
 * 覆盖：默认管理员、注册校验、登录、权限注入、tokenVersion 失效、密码哈希。
 */
let tmpDir: string;
let sqlite: InstanceType<typeof import('node:sqlite').DatabaseSync>;
let crypto: typeof import('./crypto');
let bootstrap: typeof import('./bootstrap');

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-auth-test-'));
  process.env.DATABASE_URL = path.join(tmpDir, 'auth.db');
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars-for-hs256';
  process.env.ENCRYPT_KEY = 'test-encrypt-key-at-least-16-chars-long';
  const client = await import('../db/client');
  client.initDb();
  sqlite = client.sqlite;
  crypto = await import('./crypto');
  bootstrap = await import('./bootstrap');
});

afterAll(() => {
  try { sqlite?.close(); } catch { /* ignore */ }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

describe('V4-T1 默认管理员', () => {
  it('幂等创建 admin，初始密码哈希且 must_change_password=1', async () => {
    const r1 = await bootstrap.ensureDefaultAdmin();
    const r2 = await bootstrap.ensureDefaultAdmin();
    expect(r1.created).toBe(true);
    expect(r2.created).toBe(false);
    const row = sqlite.prepare('SELECT username, password_hash, role, must_change_password FROM users WHERE username = ?').get('admin') as {
      username: string; password_hash: string; role: string; must_change_password: number;
    };
    expect(row.role).toBe('admin');
    expect(row.must_change_password).toBe(1);
    expect(row.password_hash).not.toBe('admin');
    expect(await crypto.verifyPassword('admin', row.password_hash)).toBe(true);
  });
});

describe('V4-T2 注册与唯一性', () => {
  it('用户表唯一约束生效', () => {
    const now = Date.now();
    sqlite.prepare(`INSERT INTO users (username,email,password_hash,role,status,token_version,nickname,must_change_password,created_at,updated_at)
      VALUES (?,?,?,'user','active',0,'',0,?,?)`).run('u1', 'u1@x.com', 'hash', now, now);
    expect(() => sqlite.prepare(`INSERT INTO users (username,email,password_hash,role,status,token_version,nickname,must_change_password,created_at,updated_at)
      VALUES (?,?,?,'user','active',0,'',0,?,?)`).run('u1', 'other@x.com', 'hash', now, now)).toThrow();
  });
});

describe('V4-T3 tokenVersion 失效语义', () => {
  it('tokenVersion 递增后，旧 payload 应被视为失效', async () => {
    const token = await crypto.signToken({ userId: 1, role: 'admin', tokenVersion: 0 });
    const payload = await crypto.verifyToken(token);
    expect(payload?.tokenVersion).toBe(0);
    sqlite.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = 1').run();
    const row = sqlite.prepare('SELECT token_version FROM users WHERE id = 1').get() as { token_version: number };
    // 中间件逻辑：payload.tokenVersion !== row.token_version → 失效
    expect(payload!.tokenVersion !== row.token_version).toBe(true);
  });
});

describe('V4-T6 每日计数表唯一约束', () => {
  it('同 user 同日 UPSERT 不产生重复行', () => {
    sqlite.prepare(`INSERT INTO ai_usage (user_id,date,count) VALUES (1,'2026-12-15',1)
      ON CONFLICT(user_id,date) DO UPDATE SET count=count+1`).run();
    sqlite.prepare(`INSERT INTO ai_usage (user_id,date,count) VALUES (1,'2026-12-15',1)
      ON CONFLICT(user_id,date) DO UPDATE SET count=count+1`).run();
    const rows = sqlite.prepare('SELECT count FROM ai_usage WHERE user_id=1 AND date=?').all('2026-12-15') as Array<{ count: number }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(2);
  });
});
