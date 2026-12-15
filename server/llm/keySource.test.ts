import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

/**
 * V4-T18 后台 Key 接入 LLM 测试：
 * 后台加密 Key 优先于 .env；解密失败回退；provider 即时重建。
 */
let tmpDir: string;
let sqlite: InstanceType<typeof import('node:sqlite').DatabaseSync>;
let providers: typeof import('./providers');
let crypto: typeof import('../auth/crypto');

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-key-src-test-'));
  process.env.DATABASE_URL = path.join(tmpDir, 'key.db');
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.ENCRYPT_KEY = 'test-encrypt-key-at-least-16-chars';
  process.env.LLM_PROVIDER = 'deepseek';
  process.env.LLM_API_KEY = 'sk-from-env-key';
  const client = await import('../db/client');
  client.initDb();
  sqlite = client.sqlite;
  crypto = await import('../auth/crypto');
  providers = await import('./providers');
});

afterAll(() => {
  try { sqlite?.close(); } catch { /* ignore */ }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
  delete process.env.LLM_API_KEY;
});

describe('V4-T18 后台 Key 接入', () => {
  it('无后台 Key 时用 .env Key', () => {
    expect(providers.resolveApiKey()).toBe('sk-from-env-key');
  });

  it('后台加密 Key 优先于 .env', () => {
    const enc = crypto.encryptSecret('sk-from-admin-backend');
    sqlite.prepare(`INSERT INTO app_config (key,value,category,label,description,default_value,unit,updated_at)
      VALUES ('secret:llm',?,'secret','','','','',?)`).run(enc, Date.now());
    expect(providers.resolveApiKey()).toBe('sk-from-admin-backend');
  });

  it('后台 Key 损坏（解密失败）时回退 .env', () => {
    sqlite.prepare("UPDATE app_config SET value='bad.cipher.text' WHERE key='secret:llm'").run();
    expect(providers.resolveApiKey()).toBe('sk-from-env-key');
    // 清理
    sqlite.prepare("DELETE FROM app_config WHERE key='secret:llm'").run();
  });

  it('后台改 Key 后 getProvider 自动重建（即时生效）', () => {
    providers.resetProvider();
    const p1 = providers.getProvider();
    expect((p1 as { apiKey?: string }).apiKey).toBe('sk-from-env-key');
    // 后台填入新 Key
    const enc = crypto.encryptSecret('sk-new-admin-key');
    sqlite.prepare(`INSERT INTO app_config (key,value,category,label,description,default_value,unit,updated_at)
      VALUES ('secret:llm',?,'secret','','','','',?)`).run(enc, Date.now());
    const p2 = providers.getProvider();
    expect((p2 as { apiKey?: string }).apiKey).toBe('sk-new-admin-key');
    expect(p2).not.toBe(p1); // 确实重建了
  });
});
