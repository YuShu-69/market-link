/**
 * 历史行情定时更新调度器（V3-T4）。
 *
 * 每日收盘后（北京时间 15:30 = UTC 07:30）自动拉取历史并重算相关性矩阵。
 * 用 setTimeout 自调度（对齐到下一个 07:30 UTC），不引入 cron 依赖；失败仅记日志，
 * 不影响主服务。可通过 V3_HISTORY_CRON=0 关闭。
 */
import { refreshHistory, recompute } from './correlationService';

const DAILY_MS = 24 * 60 * 60 * 1000;
const TARGET_HOUR_UTC = 7;  // 北京时间 15:30
const TARGET_MIN_UTC = 30;

/** 距离下一个目标时刻的毫秒数 */
export function msUntilNextRun(now = new Date()): number {
  const target = new Date(now);
  target.setUTCHours(TARGET_HOUR_UTC, TARGET_MIN_UTC, 0, 0);
  if (target.getTime() <= now.getTime()) target.setTime(target.getTime() + DAILY_MS);
  return target.getTime() - now.getTime();
}

let timer: ReturnType<typeof setTimeout> | null = null;

/** 启动定时任务（幂等） */
export function startHistoryScheduler(): void {
  if (process.env.V3_HISTORY_CRON === '0') return;
  if (timer) return;
  const schedule = () => {
    timer = setTimeout(async () => {
      try {
        const h = await refreshHistory(250);
        const c = recompute(60, 0.3);
        console.log(`[history-cron] 完成: ${h.nodes} 节点 / ${h.bars} 条, 矩阵 ${c.pairs} 对`);
      } catch (err) {
        console.warn('[history-cron] 失败:', err instanceof Error ? err.message : err);
      } finally {
        schedule(); // 无论成败都安排下一次
      }
    }, msUntilNextRun());
    // 不阻止进程退出
    timer.unref?.();
  };
  schedule();
  console.log(`[history-cron] 已启动，下次执行约 ${Math.round(msUntilNextRun() / 60000)} 分钟后（北京时间 15:30）`);
}
