import type { MarketNode, Region } from '../types';

/**
 * 涨跌配色模块（PRD 4.4 / 架构第 7 章）
 * - 双体系：cn 红涨绿跌；intl 蓝涨红跌
 * - 幅度插值：|涨跌幅| 越大颜色越深，5% 封顶
 * - 0 附近（<0.05%）为中性灰
 * - 涨跌方向同时用箭头 ↑/↓ 双重编码，兼顾色弱用户
 */

const PALETTES: Record<Region, { up: [number, number, number]; down: [number, number, number] }> = {
  // 国内：红涨绿跌
  cn: { up: [229, 57, 53], down: [67, 160, 71] },
  // 国际：蓝涨红跌
  intl: { up: [30, 136, 229], down: [229, 57, 53] },
};

const NEUTRAL: [number, number, number] = [158, 158, 158];

/** 幅度→强度，5% 封顶；再用中性色向目标色插值（越深越强） */
function intensity(changePercent: number): number {
  return Math.min(Math.abs(changePercent) / 5, 1);
}

function mix(from: [number, number, number], to: [number, number, number], t: number): string {
  const r = Math.round(from[0] + (to[0] - from[0]) * t);
  const g = Math.round(from[1] + (to[1] - from[1]) * t);
  const b = Math.round(from[2] + (to[2] - from[2]) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

/** 节点填充色 */
export function getNodeColor(node: MarketNode): string {
  const cp = node.changePercent;
  if (Math.abs(cp) < 0.05) return `rgb(${NEUTRAL.join(', ')})`;
  const palette = PALETTES[node.region];
  const target = cp > 0 ? palette.up : palette.down;
  return mix(NEUTRAL, target, intensity(cp));
}

/** 节点边框色（比填充更深，保证对比度） */
export function getNodeBorderColor(node: MarketNode): string {
  const cp = node.changePercent;
  if (Math.abs(cp) < 0.05) return '#bdbdbd';
  const palette = PALETTES[node.region];
  const target = cp > 0 ? palette.up : palette.down;
  const t = Math.min(intensity(cp) + 0.25, 1);
  return mix(NEUTRAL, target, t);
}

/** 节点尺寸：幅度越大节点越大 */
export function getNodeSize(node: MarketNode): number {
  return 42 + intensity(node.changePercent) * 26;
}

/** 方向箭头（色弱友好双重编码） */
export function getDirectionArrow(changePercent: number): string {
  if (Math.abs(changePercent) < 0.05) return '–';
  return changePercent > 0 ? '↑' : '↓';
}

/** 带符号的涨跌幅文本 */
export function formatChange(changePercent: number): string {
  const sign = changePercent > 0 ? '+' : '';
  return `${sign}${changePercent.toFixed(2)}%`;
}

/**
 * 关联边颜色：
 * - 高亮（正在传导）用亮橙
 * - 否则按权重方向：正=蓝灰同向，负=紫红反向；透明度随 |weight|
 */
export function getEdgeColor(weight: number, highlighted = false): string {
  if (highlighted) return '#ff9800';
  const alpha = (0.25 + Math.min(Math.abs(weight), 1) * 0.5).toFixed(2);
  return weight >= 0 ? `rgba(66, 133, 244, ${alpha})` : `rgba(156, 39, 176, ${alpha})`;
}

/** 边宽度随关联强度 */
export function getEdgeWidth(weight: number, highlighted = false): number {
  return highlighted ? 3.5 : 1 + Math.abs(weight) * 2.5;
}

/** 图例用的配色色块（纯方向色，不掺幅度） */
export function getLegendSwatch(region: Region, direction: 'up' | 'down'): string {
  const [r, g, b] = PALETTES[region][direction];
  return `rgb(${r}, ${g}, ${b})`;
}
