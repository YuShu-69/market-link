/**
 * 会员到期定时检查（V4-T14）：每日北京时间 03:00 检查过期降级 + 到期前 3 天提醒。
 */
import { checkExpiringMemberships } from './membership';

const DAY_MS = 24 * 60 * 60 * 1000;
const TARGET_HOUR_UTC = 19; // 北京时间 03:00 = UTC 19:00（前一天）

function nextRunMs(now = new Date()): number {
  const t = new Date(now);
  t.setUTCHours(TARGET_HOUR_UTC, 0, 0, 0);
  if (t.getTime() <= now.getTime()) t.setTime(t.getTime() + DAY_MS);
  return t.getTime() - now.getTime();
}

let timer: ReturnType<typeof setTimeout> | null = null;

export function startMembershipScheduler(): void {
  if (timer) return;
  const schedule = () => {
    timer = setTimeout(() => {
      try {
        const r = checkExpiringMemberships();
        console.log(`[member-cron] 完成: 降级 ${r.downgraded} 人, 提醒 ${r.reminded} 人`);
      } catch (err) {
        console.warn('[member-cron] 失败:', err instanceof Error ? err.message : err);
      } finally { schedule(); }
    }, nextRunMs());
    timer.unref?.();
  };
  schedule();
  console.log(`[member-cron] 已启动，下次约 ${Math.round(nextRunMs() / 60000)} 分钟后（北京时间 03:00）`);
}
