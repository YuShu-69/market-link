/**
 * 相关性服务编排（V3-T4/T5）：
 * - refreshHistory：拉取有历史数据的节点日线入库（幂等 upsert）
 * - recompute：读库按窗口计算相关性矩阵，写 correlation 表
 * - getMatrix / getDataEdges：供 /api/weights 与前端消费
 */
import { sqlite } from '../db/client';
import { fetchHistory, historyNodes } from '../datasource/historySource';
import { computeCorrelationMatrix, type HistoryBar, type CorrelationPair } from './correlation';

const DEFAULT_WINDOW = 60;
const DEFAULT_THRESHOLD = 0.3;

/** 拉取并入库历史行情（幂等：同 node+date 覆盖） */
export async function refreshHistory(days = 250): Promise<{ nodes: number; bars: number }> {
  let bars = 0, nodes = 0;
  for (const nodeId of historyNodes()) {
    try {
      const rows = await fetchHistory(nodeId, days);
      if (rows.length === 0) continue;
      const fetchedAt = Date.now();
      for (const row of rows) {
        // 用原生 sqlite 做 UPSERT（避免 Drizzle sqlite-proxy 对 onConflict 的兼容差异）
        sqlite.prepare(
          `INSERT INTO history (node_id, date, close, fetched_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(node_id, date) DO UPDATE SET close=excluded.close, fetched_at=excluded.fetched_at`,
        ).run(nodeId, row.date, row.close, fetchedAt);
      }
      nodes++;
      bars += rows.length;
    } catch (err) {
      console.warn(`[history] ${nodeId} 拉取失败:`, err instanceof Error ? err.message : err);
    }
  }
  return { nodes, bars };
}

/** 从库读某节点日线 */
function loadHistory(nodeId: string): HistoryBar[] {
  const rows = sqlite.prepare(
    'SELECT date, close FROM history WHERE node_id = ? ORDER BY date ASC',
  ).all(nodeId) as Array<{ date: string; close: number }>;
  return rows.map((r) => ({ date: r.date, close: Number(r.close) }));
}

/** 重算相关性矩阵并入库（先清同窗口旧数据，再写入新结果） */
export function recompute(window = DEFAULT_WINDOW, threshold = DEFAULT_THRESHOLD): { pairs: number } {
  const ids = historyNodes();
  const histories: Record<string, HistoryBar[]> = {};
  for (const id of ids) histories[id] = loadHistory(id);

  const pairs = computeCorrelationMatrix(histories, window, threshold);
  const now = Date.now();
  // 清理该窗口的旧矩阵
  sqlite.prepare('DELETE FROM correlation WHERE window = ?').run(window);
  const insert = sqlite.prepare(
    'INSERT INTO correlation (node_a, node_b, r, window, sample_size, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  for (const p of pairs) {
    insert.run(p.nodeA, p.nodeB, p.r, p.window, p.sampleSize, now);
  }
  return { pairs: pairs.length };
}

/** 读取当前矩阵（默认取最新窗口的一批） */
export function getMatrix(window = DEFAULT_WINDOW): CorrelationPair[] {
  const rows = sqlite.prepare(
    'SELECT node_a, node_b, r, window, sample_size FROM correlation WHERE window = ? ORDER BY ABS(r) DESC',
  ).all(window) as Array<{ node_a: string; node_b: string; r: number; window: number; sample_size: number }>;
  return rows.map((r) => ({
    nodeA: r.node_a, nodeB: r.node_b, r: Number(r.r),
    window: r.window, sampleSize: r.sample_size,
  }));
}

/** 历史数据统计（供状态查询） */
export function historyStats(): { nodes: number; bars: number; earliest: string | null; latest: string | null } {
  const row = sqlite.prepare(
    'SELECT COUNT(DISTINCT node_id) AS nodes, COUNT(*) AS bars, MIN(date) AS earliest, MAX(date) AS latest FROM history',
  ).get() as { nodes: number; bars: number; earliest: string | null; latest: string | null };
  return {
    nodes: Number(row.nodes) || 0,
    bars: Number(row.bars) || 0,
    earliest: row.earliest ?? null,
    latest: row.latest ?? null,
  };
}
