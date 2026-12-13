/**
 * 相关性矩阵计算（V3-T5，纯函数）。
 *
 * - 60 交易日滚动 Pearson 相关系数 r ∈ [-1, 1]
 * - 按日期对齐：只取两节点都有的交易日，缺失丢弃
 * - |r| < threshold(0.3) 视为弱关联，不输出（不建数据边）
 * - weightData = r（保留正负号：正=同向，负=反向，与 PRD 一致）
 * - 可选非线性压缩 sign(r)*sqrt(|r|) 由调用方决定，本函数输出原始 r
 *
 * 纯函数、无 IO，便于单测覆盖边界（样本不足/常序列/阈值过滤）。
 */

/** 单条日线 */
export interface HistoryBar {
  date: string;
  close: number;
}

/** 一对节点的相关性结果 */
export interface CorrelationPair {
  nodeA: string;
  nodeB: string;
  r: number;
  window: number;
  sampleSize: number;
}

/** Pearson 相关系数：两等长数组；返回 NaN 表示无法计算（常序列/样本不足） */
export function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return NaN;
  let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; }
  const mx = sx / n, my = sy / n;
  let num = 0, dx2 = 0, dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const den = Math.sqrt(dx2 * dy2);
  if (den === 0) return NaN; // 常序列无相关性
  return num / den;
}

/** 按日期对齐两组日线（只保留双方都有的日期，按日期升序） */
export function alignByDate(
  a: HistoryBar[],
  b: HistoryBar[],
): { dates: string[]; aCloses: number[]; bCloses: number[] } {
  const mapB = new Map(b.map((x) => [x.date, x.close]));
  const dates: string[] = [];
  const aCloses: number[] = [];
  const bCloses: number[] = [];
  for (const bar of a) {
    const v = mapB.get(bar.date);
    if (v === undefined) continue;
    dates.push(bar.date);
    aCloses.push(bar.close);
    bCloses.push(v);
  }
  return { dates, aCloses, bCloses };
}

/**
 * 计算相关性矩阵。
 * @param histories nodeId -> 日线序列（已按日期升序）
 * @param window 滚动窗口（交易日），默认 60；取每个序列最近 window 天
 * @param threshold |r| 阈值，默认 0.3；低于此值不输出
 */
export function computeCorrelationMatrix(
  histories: Record<string, HistoryBar[]>,
  window = 60,
  threshold = 0.3,
): CorrelationPair[] {
  const ids = Object.keys(histories).filter((id) => histories[id].length > 0);
  const pairs: CorrelationPair[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j];
      // 各取最近 window 天
      const aRecent = histories[a].slice(-window);
      const bRecent = histories[b].slice(-window);
      const { aCloses, bCloses } = alignByDate(aRecent, bRecent);
      if (aCloses.length < Math.max(10, Math.floor(window / 2))) continue; // 对齐后样本太少，跳过
      const r = pearson(aCloses, bCloses);
      if (!Number.isFinite(r) || Math.abs(r) < threshold) continue;
      pairs.push({
        nodeA: a,
        nodeB: b,
        r: +r.toFixed(4),
        window,
        sampleSize: aCloses.length,
      });
    }
  }
  return pairs;
}

/** 权重映射：相关系数 -> weightData（可选用压缩避免极端值主导） */
export function rToWeight(r: number, compress = false): number {
  const w = compress ? Math.sign(r) * Math.sqrt(Math.abs(r)) : r;
  return +w.toFixed(4);
}
