/**
 * 会员与卡密服务（V4-T12/T13/T14）。
 *
 * 关键逻辑：卡密兑换的「时长叠加」+「防重复/并发」。
 * - 事务：用 node:sqlite 的 BEGIN IMMEDIATE / COMMIT / ROLLBACK 包住整个兑换，防并发重复兑换
 * - 条件更新：UPDATE cards SET status='used' WHERE code=? AND status='unused'，changes===1 才继续
 * - 时长叠加：若当前 membership 未过期，从 expires_at 顺延；否则从 now 起算
 * - 兑换后升级 role=member；到期定时任务降级 user
 */
import { sqlite } from '../db/client';

/** 会员档位：时长（天）与价格（元），价格配置化见 app_config（V4 定价可变） */
export const MEMBER_PLANS: Record<string, { days: number; price: number; label: string }> = {
  month:    { days: 30,  price: 29.9,  label: '月度会员' },
  quarter:  { days: 90,  price: 59.9,  label: '季度会员' },
  year:     { days: 365, price: 199,   label: '年度会员' },
};

export interface RedeemResult {
  ok: boolean;
  error?: string;
  plan?: string;
  daysAdded?: number;
  newExpiresAt?: number;
}

/** 生成随机卡密：YYYY-XXXX-XXXX-XXXX（防猜测，22 位随机） */
export function generateCardCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去掉易混淆 I/O/0/1
  const rand = (n: number) => Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${rand(4)}-${rand(4)}-${rand(4)}-${rand(4)}`;
}

/**
 * 兑换卡密（事务）。
 * @param code 卡密
 * @param userId 兑换用户
 * @param createdBy 操作者 id（用户自兑为自己；后台代兑为 admin）
 */
export function redeemCard(code: string, userId: number, createdBy: number | null = userId): RedeemResult {
  const normalized = code.trim().toUpperCase();
  const card = sqlite.prepare('SELECT id, code, type, status FROM cards WHERE code = ?').get(normalized) as {
    id: number; code: string; type: string; status: string;
  } | undefined;
  if (!card) return { ok: false, error: '卡密不存在' };
  if (card.status === 'used') return { ok: false, error: '卡密已被使用' };
  if (card.status === 'void') return { ok: false, error: '卡密已作废' };
  const plan = MEMBER_PLANS[card.type];
  if (!plan) return { ok: false, error: '未知卡密类型' };

  let committed = false;
  try {
    sqlite.exec('BEGIN IMMEDIATE');

    // 条件更新：只有仍为 unused 才能占用（防并发重复兑换）
    const claim = sqlite.prepare("UPDATE cards SET status='used', used_by=?, used_at=? WHERE id=? AND status='unused'")
      .run(userId, Date.now(), card.id);
    if (claim.changes !== 1) {
      sqlite.exec('ROLLBACK');
      return { ok: false, error: '卡密已被使用' };
    }

    // 当前会员状态
    const now = Date.now();
    const existing = sqlite.prepare('SELECT expires_at FROM memberships WHERE user_id = ?').get(userId) as { expires_at: number } | undefined;
    const base = existing && existing.expires_at > now ? existing.expires_at : now; // 未过期则顺延，否则从现在起
    const newExpiresAt = base + plan.days * 24 * 60 * 60 * 1000;

    sqlite.prepare(`INSERT INTO memberships (user_id, level, expires_at, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET level=excluded.level, expires_at=excluded.expires_at, updated_at=excluded.updated_at`)
      .run(userId, card.type, newExpiresAt, now);
    sqlite.prepare("UPDATE users SET role='member', updated_at=? WHERE id=?").run(now, userId);

    sqlite.exec('COMMIT');
    committed = true;
    return { ok: true, plan: card.type, daysAdded: plan.days, newExpiresAt };
  } catch (err) {
    if (!committed) { try { sqlite.exec('ROLLBACK'); } catch { /* ignore */ } }
    return { ok: false, error: `兑换失败：${err instanceof Error ? err.message : String(err)}` };
  }
}

/** 为指定用户手动开通/续费（后台 T17） */
export function grantMembership(userId: number, plan: string, days?: number): RedeemResult {
  const p = MEMBER_PLANS[plan];
  if (!p && !days) return { ok: false, error: '未知档位' };
  const addDays = days ?? p.days;
  const now = Date.now();
  const existing = sqlite.prepare('SELECT expires_at FROM memberships WHERE user_id = ?').get(userId) as { expires_at: number } | undefined;
  const base = existing && existing.expires_at > now ? existing.expires_at : now;
  const newExpiresAt = base + addDays * 24 * 60 * 60 * 1000;
  try {
    sqlite.exec('BEGIN IMMEDIATE');
    sqlite.prepare(`INSERT INTO memberships (user_id, level, expires_at, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET level=excluded.level, expires_at=excluded.expires_at, updated_at=excluded.updated_at`)
      .run(userId, plan in MEMBER_PLANS ? plan : 'month', newExpiresAt, now);
    sqlite.prepare("UPDATE users SET role='member', updated_at=? WHERE id=?").run(now, userId);
    sqlite.exec('COMMIT');
    return { ok: true, plan, daysAdded: addDays, newExpiresAt };
  } catch (err) {
    try { sqlite.exec('ROLLBACK'); } catch { /* ignore */ }
    return { ok: false, error: `开通失败：${err instanceof Error ? err.message : String(err)}` };
  }
}

/**
 * 每日检查过期会员并降级（V4-T14）。
 * 到期前 3 天生成站内提醒（写 announcements? 用日志 detail 标记，前端用户中心读取）。
 */
export function checkExpiringMemberships(): { downgraded: number; reminded: number } {
  const now = Date.now();
  let downgraded = 0, reminded = 0;

  // 过期降级
  const expired = sqlite.prepare("SELECT user_id FROM memberships WHERE expires_at < ?").all(now) as Array<{ user_id: number }>;
  for (const row of expired) {
    const r = sqlite.prepare("UPDATE users SET role='user', updated_at=? WHERE id=? AND role='member'").run(now, row.user_id);
    if (r.changes > 0) downgraded++;
  }

  // 到期前 3 天提醒（避免重复：reminded_at 记录）
  const threeDays = 3 * 24 * 60 * 60 * 1000;
  const soon = sqlite.prepare('SELECT user_id, expires_at, reminded_at FROM memberships WHERE expires_at BETWEEN ? AND ?')
    .all(now, now + threeDays) as Array<{ user_id: number; expires_at: number; reminded_at: number | null }>;
  for (const row of soon) {
    if (row.reminded_at && row.reminded_at > now - threeDays) continue; // 已提醒过
    sqlite.prepare('UPDATE memberships SET reminded_at=? WHERE user_id=?').run(now, row.user_id);
    const expireDate = new Date(row.expires_at).toLocaleDateString('zh-CN');
    // V4-T14 修复：提醒写入用户私有通知（通知铃铛可见），不再只写审计日志
    sqlite.prepare('INSERT INTO user_notices (user_id, title, content, read, created_at) VALUES (?, ?, ?, 0, ?)')
      .run(row.user_id, '会员即将到期', `您的会员将于 ${expireDate} 到期，续费后可继续享受 AI 无限分析等权益。`, now);
    sqlite.prepare('INSERT INTO logs (user_id, type, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(row.user_id, 'operation', 'membership_expiring', `会员将于 ${expireDate} 到期`, '', now);
    reminded++;
  }
  return { downgraded, reminded };
}

/**
 * 取消会员（V4 优化）：删除会员记录并降级为 user。
 * 后台取消会员身份时调用，避免用户中心仍显示过期时间造成误导。
 */
export function revokeMembership(userId: number): { ok: boolean; revoked: boolean } {
  try {
    sqlite.exec('BEGIN IMMEDIATE');
    const del = sqlite.prepare('DELETE FROM memberships WHERE user_id = ?').run(userId);
    sqlite.prepare("UPDATE users SET role='user', updated_at=? WHERE id=? AND role='member'").run(Date.now(), userId);
    sqlite.exec('COMMIT');
    return { ok: true, revoked: del.changes > 0 };
  } catch (err) {
    try { sqlite.exec('ROLLBACK'); } catch { /* ignore */ }
    return { ok: false, revoked: false };
  }
}

/**
 * 查询用户会员信息。
 * 关键（V4 优化）：只有 role=member/admin 才返回会员数据；
 * 被管理员取消会员后 role 已降级，即使 memberships 残留记录也不展示，避免误导。
 */
export function getMembership(userId: number): { level: string | null; expiresAt: number | null; daysLeft: number } | null {
  const user = sqlite.prepare('SELECT role FROM users WHERE id=?').get(userId) as { role: string } | undefined;
  if (!user || (user.role !== 'member' && user.role !== 'admin')) return null;
  const row = sqlite.prepare('SELECT level, expires_at FROM memberships WHERE user_id = ?').get(userId) as { level: string; expires_at: number } | undefined;
  if (!row) return null;
  return {
    level: row.level,
    expiresAt: row.expires_at,
    daysLeft: Math.max(0, Math.ceil((row.expires_at - Date.now()) / (24 * 60 * 60 * 1000))),
  };
}
