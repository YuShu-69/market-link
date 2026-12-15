import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

/**
 * V4-T12/T13/T14 会员服务测试：独立临时 DB。
 * 覆盖：卡密生成唯一性、兑换成功、时长叠加、防重复、到期降级、提醒。
 */
let tmpDir: string;
let sqlite: InstanceType<typeof import('node:sqlite').DatabaseSync>;
let svc: typeof import('./membership');

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-member-test-'));
  process.env.DATABASE_URL = path.join(tmpDir, 'member.db');
  const client = await import('../db/client');
  client.initDb();
  sqlite = client.sqlite;
  svc = await import('./membership');
});

afterAll(() => {
  try { sqlite?.close(); } catch { /* ignore */ }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

function addUser(username: string, role = 'user'): number {
  const now = Date.now();
  sqlite.prepare(`INSERT INTO users (username,email,password_hash,role,status,token_version,nickname,must_change_password,created_at,updated_at)
    VALUES (?,?,?,?,'active',0,'',0,?,?)`).run(username, `${username}@x.com`, 'hash', role, now, now);
  return Number((sqlite.prepare('SELECT id FROM users WHERE username=?').get(username) as { id: number }).id);
}

function addCard(code: string, type = 'month'): void {
  sqlite.prepare("INSERT INTO cards (code,type,status,batch_id,created_at) VALUES (?,?,'unused','T',?)").run(code, type, Date.now());
}

describe('V4-T13 卡密生成', () => {
  it('生成格式为 4-4-4-4 且无易混淆字符', () => {
    const code = svc.generateCardCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });
});

describe('V4-T13 卡密兑换', () => {
  it('兑换成功：会员升级 + 到期时间正确（从现在起 30 天）', () => {
    const uid = addUser('redeem1');
    addCard('AAAA-BBBB-CCCC-DDDD');
    const before = Date.now();
    const r = svc.redeemCard('aaaa-bbbb-cccc-dddd', uid); // 小写也应成功
    expect(r.ok).toBe(true);
    expect(r.daysAdded).toBe(30);
    const role = (sqlite.prepare('SELECT role FROM users WHERE id=?').get(uid) as { role: string }).role;
    expect(role).toBe('member');
    const m = svc.getMembership(uid);
    expect(m?.level).toBe('month');
    expect(m!.expiresAt).toBeGreaterThanOrEqual(before + 30 * 86400000 - 1000);
  });

  it('防重复：同一卡密第二次兑换失败', () => {
    const uid = addUser('redeem2');
    addCard('EEEE-FFFF-GGGG-HHHH');
    expect(svc.redeemCard('EEEE-FFFF-GGGG-HHHH', uid).ok).toBe(true);
    const r2 = svc.redeemCard('EEEE-FFFF-GGGG-HHHH', uid);
    expect(r2.ok).toBe(false);
    expect(r2.error).toContain('已被使用');
  });

  it('时长叠加：未到期再兑换，从原到期日顺延', () => {
    const uid = addUser('redeem3', 'member');
    const future = Date.now() + 10 * 86400000;
    sqlite.prepare('INSERT INTO memberships (user_id, level, expires_at, updated_at) VALUES (?,?,?,?)').run(uid, 'month', future, Date.now());
    addCard('IIII-JJJJ-KKKK-LLLL', 'year');
    const r = svc.redeemCard('IIII-JJJJ-KKKK-LLLL', uid);
    expect(r.ok).toBe(true);
    expect(r.daysAdded).toBe(365);
    // 新到期 ≈ 原到期 + 365 天
    expect(r.newExpiresAt).toBeGreaterThanOrEqual(future + 365 * 86400000 - 1000);
  });

  it('未知/作废卡密正确拒绝', () => {
    const uid = addUser('redeem4');
    expect(svc.redeemCard('NOT-EXIST-CODE-XXXX', uid).ok).toBe(false);
    sqlite.prepare("INSERT INTO cards (code,type,status,batch_id,created_at) VALUES ('VOID-CARD-X-1','month','void','T',?)").run(Date.now());
    const r = svc.redeemCard('VOID-CARD-X-1', uid);
    expect(r.ok).toBe(false);
    expect(r.error).toContain('作废');
  });
});

describe('V4-T14 到期降级与提醒', () => {
  it('过期会员降级为 user', () => {
    const uid = addUser('expire1', 'member');
    sqlite.prepare('INSERT INTO memberships (user_id, level, expires_at, updated_at) VALUES (?,?,?,?)').run(uid, 'month', Date.now() - 1000, Date.now());
    const r = svc.checkExpiringMemberships();
    expect(r.downgraded).toBeGreaterThanOrEqual(1);
    const role = (sqlite.prepare('SELECT role FROM users WHERE id=?').get(uid) as { role: string }).role;
    expect(role).toBe('user');
  });

  it('到期前 3 天生成提醒日志 + 用户私有通知（T14 触达）', () => {
    const uid = addUser('expire2', 'member');
    sqlite.prepare('INSERT INTO memberships (user_id, level, expires_at, updated_at) VALUES (?,?,?,?)').run(uid, 'month', Date.now() + 2 * 86400000, Date.now());
    const r = svc.checkExpiringMemberships();
    expect(r.reminded).toBeGreaterThanOrEqual(1);
    const log = sqlite.prepare("SELECT detail FROM logs WHERE user_id=? AND action='membership_expiring'").get(uid) as { detail: string } | undefined;
    expect(log?.detail).toContain('到期');
    // T14 修复：提醒必须写入用户可见的私有通知
    const notice = sqlite.prepare('SELECT title, content FROM user_notices WHERE user_id=?').get(uid) as { title: string; content: string } | undefined;
    expect(notice?.title).toBe('会员即将到期');
    expect(notice?.content).toContain('到期');
  });
});
