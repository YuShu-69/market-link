import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

/** V4 优化点 1/2/3/4 的逻辑测试 */
let tmpDir: string;
let sqlite: InstanceType<typeof import('node:sqlite').DatabaseSync>;
let svc: typeof import('./membership');
let config: typeof import('../engine/configService');

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-opt-test-'));
  process.env.DATABASE_URL = path.join(tmpDir, 'opt.db');
  const client = await import('../db/client');
  client.initDb();
  sqlite = client.sqlite;
  svc = await import('./membership');
  config = await import('../engine/configService');
});

afterAll(() => {
  try { sqlite?.close(); } catch { /* ignore */ }
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
});

function addUser(name: string, role = 'user'): number {
  const now = Date.now();
  sqlite.prepare(`INSERT INTO users (username,email,password_hash,role,status,token_version,nickname,must_change_password,created_at,updated_at)
    VALUES (?,?,?,?,'active',0,'',0,?,?)`).run(name, `${name}@x.com`, 'hash', role, now, now);
  return Number((sqlite.prepare('SELECT id FROM users WHERE username=?').get(name) as { id: number }).id);
}

describe('优化点2：取消会员后不显示过期时间', () => {
  it('revokeMembership 删除会员记录并降级', () => {
    const uid = addUser('revoke1', 'member');
    sqlite.prepare('INSERT INTO memberships (user_id,level,expires_at,updated_at) VALUES (?,?,?,?)').run(uid, 'year', Date.now() + 365 * 86400000, Date.now());
    expect(svc.getMembership(uid)).not.toBeNull();
    const r = svc.revokeMembership(uid);
    expect(r.ok).toBe(true);
    expect(svc.getMembership(uid)).toBeNull(); // 取消后不再显示
    const role = (sqlite.prepare('SELECT role FROM users WHERE id=?').get(uid) as { role: string }).role;
    expect(role).toBe('user');
  });

  it('role=user 时即使 memberships 有残留也返回 null', () => {
    const uid = addUser('revoke2', 'user');
    sqlite.prepare('INSERT INTO memberships (user_id,level,expires_at,updated_at) VALUES (?,?,?,?)').run(uid, 'month', Date.now() + 30 * 86400000, Date.now());
    expect(svc.getMembership(uid)).toBeNull();
  });
});

describe('优化点3：会员时长设置与叠加', () => {
  it('grantMembership 指定天数生效', () => {
    const uid = addUser('grant1');
    const r = svc.grantMembership(uid, 'month', 45);
    expect(r.ok).toBe(true);
    expect(r.daysAdded).toBe(45);
    expect(svc.getMembership(uid)?.daysLeft).toBeGreaterThanOrEqual(44);
  });
});

describe('优化点4：价格/微信号配置可改', () => {
  it('无范围约束的微信号接受字符串，有范围的价格校验数值', () => {
    expect(config.updateConfig('contact_wechat', 'my_wechat_123').ok).toBe(true);
    expect(config.updateConfig('price_month', '39.9').ok).toBe(true);
    expect(config.updateConfig('price_month', 'abc').ok).toBe(false); // 价格必须数值
    expect(config.updateConfig('price_month', '99999').ok).toBe(false); // 超范围
  });
});
