import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

let tmpDir: string;
let client: typeof import('../db/client');
let flags: typeof import('./featureFlags');

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-flags-'));
  process.env.DATABASE_URL = path.join(tmpDir, 'test.db');
  client = await import('../db/client');
  client.initDb();
  flags = await import('./featureFlags');
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  delete process.env.DATABASE_URL;
});

describe('功能开关生效判定', () => {
  it('默认 ai_analysis 开启', () => {
    expect(flags.isFeatureEnabled('ai_analysis')).toBe(true);
  });

  it('关闭后即时判定为关（invalidate 后重读）', () => {
    client.sqlite.prepare("UPDATE features SET enabled=0 WHERE key='ai_analysis'").run();
    flags.invalidateFeatureFlags();
    expect(flags.isFeatureEnabled('ai_analysis')).toBe(false);
  });

  it('未配置的 key 默认开启（兼容旧库）', () => {
    expect(flags.isFeatureEnabled('unknown_feature')).toBe(true);
  });

  it('重新开启后恢复', () => {
    client.sqlite.prepare("UPDATE features SET enabled=1 WHERE key='ai_analysis'").run();
    flags.invalidateFeatureFlags();
    expect(flags.isFeatureEnabled('ai_analysis')).toBe(true);
  });
});
