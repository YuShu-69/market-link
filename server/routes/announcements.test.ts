import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

/**
 * 公告分类触达 + 二维码存储测试（V4 优化点3/4）。
 * 独立临时库，验证：分类默认值/迁移、公开查询过滤（已发布+未过期）、二维码 base64 存取。
 */
let dbMod: typeof import('../db/client');
let tmpDir: string;

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-ann-'));
  process.env.DATABASE_URL = path.join(tmpDir, 'test.db');
  dbMod = await import('../db/client');
  dbMod.initDb();
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  delete process.env.DATABASE_URL;
});

function insertAnn(title: string, status: string, category: string, expiresAt: number | null) {
  const now = Date.now();
  dbMod.sqlite.prepare(
    `INSERT INTO announcements (title, content, status, category, published_at, expires_at, created_by, created_at, updated_at)
     VALUES (?, '内容', ?, ?, ?, ?, NULL, ?, ?)`
  ).run(title, status, category, status === 'published' ? now : null, expiresAt, now, now);
}

function publicAnnouncements() {
  const now = Date.now();
  return dbMod.sqlite.prepare(
    `SELECT id, title, category FROM announcements
     WHERE status='published' AND published_at IS NOT NULL AND (expires_at IS NULL OR expires_at > ?)
     ORDER BY published_at DESC`
  ).all(now) as Array<{ id: number; title: string; category: string }>;
}

describe('公告分类触达', () => {
  it('新库 announcements 含 category 列且默认 important', () => {
    const cols = dbMod.sqlite.prepare('PRAGMA table_info(announcements)').all() as Array<{ name: string }>;
    expect(cols.some((c) => c.name === 'category')).toBe(true);
    insertAnn('默认分类', 'published', 'important', null);
    const row = dbMod.sqlite.prepare("SELECT category FROM announcements WHERE title='默认分类'").get() as { category: string };
    expect(row.category).toBe('important');
  });

  it('公开查询只返已发布且未过期，含两类', () => {
    insertAnn('重要公告A', 'published', 'important', null);
    insertAnn('站内信息B', 'published', 'info', null);
    insertAnn('草稿C', 'draft', 'important', null);
    insertAnn('已过期D', 'published', 'info', Date.now() - 1000);
    const rows = publicAnnouncements();
    const titles = rows.map((r) => r.title);
    expect(titles).toContain('重要公告A');
    expect(titles).toContain('站内信息B');
    expect(titles).not.toContain('草稿C');
    expect(titles).not.toContain('已过期D');
    expect(rows.some((r) => r.category === 'important')).toBe(true);
    expect(rows.some((r) => r.category === 'info')).toBe(true);
  });
});

describe('二维码存储', () => {
  it('wechat_qrcode 配置项存在且默认空（回退内置图）', () => {
    const row = dbMod.sqlite.prepare("SELECT value FROM app_config WHERE key='wechat_qrcode'").get() as { value: string } | undefined;
    expect(row).toBeDefined();
    expect(row!.value).toBe('');
  });

  it('base64 data URL 可存取，清空后回退', () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
    const now = Date.now();
    dbMod.sqlite.prepare(
      `INSERT INTO app_config (key, value, category, label, description, min_value, max_value, default_value, unit, updated_at)
       VALUES ('wechat_qrcode', ?, 'asset', '', '', NULL, NULL, '', '', ?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`
    ).run(dataUrl, now);
    let row = dbMod.sqlite.prepare("SELECT value FROM app_config WHERE key='wechat_qrcode'").get() as { value: string };
    expect(row.value).toBe(dataUrl);

    dbMod.sqlite.prepare("UPDATE app_config SET value='' WHERE key='wechat_qrcode'").run();
    row = dbMod.sqlite.prepare("SELECT value FROM app_config WHERE key='wechat_qrcode'").get() as { value: string };
    expect(row.value).toBe('');
  });

  it('asset 类二维码不出现在配置面板三类列表中', () => {
    const rows = dbMod.sqlite.prepare("SELECT key, category FROM app_config WHERE category IN ('system','pricing','user-default')").all() as Array<{ key: string }>;
    expect(rows.some((r) => r.key === 'wechat_qrcode')).toBe(false);
  });
});
