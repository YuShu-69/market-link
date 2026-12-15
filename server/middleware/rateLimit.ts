/**
 * 限流中间件（V4-T6）。
 *
 * AI 每日额度（按权限矩阵）：
 * - 游客：禁止 AI（401，引导注册）
 * - 注册用户 user：3 次/自然日（自然日 0 点重置，后端 ai_usage 表计数，不可前端篡改）
 * - 会员 member / 管理员 admin：不限次数，但设每分钟上限（防脚本刷）
 *
 * 游客操作限制（调控涨跌 1 次 / 存场景 1 次）在前端 localStorage 计数（无账号无法后端识别），
 * 后端仅对「有身份」的接口做强制限流。
 */
import type { Context } from 'hono';
import { sqlite } from '../db/client';
import { resolveAuthUser, type AuthUser } from './auth';

const USER_DAILY_AI_LIMIT = 3;
const MEMBER_PER_MINUTE_LIMIT = 30;

/** 本地日期 YYYY-MM-DD（自然日，按服务器本地时区） */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface QuotaResult {
  allowed: boolean;
  status?: number;
  error?: string;
  code?: string;      // QUOTA_EXCEEDED 等，供前端引导会员页
  user?: AuthUser | null;
  remaining?: number;
}

/**
 * 检查 AI 调用额度，并在允许时原子地 +1 计数。
 * 供 analyze 路由在调用 LLM 之前调用。
 */
export async function checkAiQuota(c: Context): Promise<QuotaResult> {
  const user = await resolveAuthUser(c);
  if (!user) {
    return { allowed: false, status: 401, error: 'AI 分析需登录后使用，游客仅限体验脑图推演' };
  }

  const now = Date.now();

  if (user.role === 'member' || user.role === 'admin') {
    // 会员/管理员：不限次数，但每分钟上限（用 logs 表统计最近 60s 的 ai 调用）
    const minuteAgo = now - 60_000;
    const recent = (sqlite.prepare("SELECT COUNT(*) AS n FROM logs WHERE user_id = ? AND type = 'ai' AND created_at >= ?")
      .get(user.id, minuteAgo) as { n: number }).n;
    if (recent >= MEMBER_PER_MINUTE_LIMIT) {
      return { allowed: false, status: 429, error: '调用过于频繁，请稍后再试' };
    }
    return { allowed: true, user, remaining: -1 }; // -1 = 无限
  }

  // 注册用户：每日 3 次，UPSERT 原子计数
  const date = today();
  sqlite.prepare(`INSERT INTO ai_usage (user_id, date, count) VALUES (?, ?, 1)
    ON CONFLICT(user_id, date) DO UPDATE SET count = count + 1`)
    .run(user.id, date);
  const row = sqlite.prepare('SELECT count FROM ai_usage WHERE user_id = ? AND date = ?').get(user.id, date) as { count: number };
  if (row.count > USER_DAILY_AI_LIMIT) {
    return { allowed: false, status: 429, error: `今日 AI 分析次数已用完（${USER_DAILY_AI_LIMIT} 次/天），升级会员可无限使用`, code: 'QUOTA_EXCEEDED', user, remaining: 0 };
  }
  return { allowed: true, user, remaining: USER_DAILY_AI_LIMIT - row.count };
}

/** 记录 AI 调用日志（会员每分钟限流依赖此日志） */
export function logAiCall(userId: number | null, action: string, detail: string, ip: string): void {
  try {
    sqlite.prepare('INSERT INTO logs (user_id, type, action, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userId, 'ai', action, detail, ip, Date.now());
  } catch { /* 日志失败不阻断 */ }
}
