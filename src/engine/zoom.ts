/**
 * 画布缩放的纯计算逻辑（供 2D / 3D 共用与单测）。
 * delta: 1 放大 / -1 缩小 / 0 重置（重置由调用方处理，这里返回原值）。
 */

/** 2D（Cytoscape）缩放级别：区间 [0.2, 3]，放大系数 1.25 */
export function nextZoom2D(current: number, delta: number, min = 0.2, max = 3): number {
  if (delta === 0) return current;
  const factor = delta > 0 ? 1.25 : 1 / 1.25;
  return Math.max(min, Math.min(max, +(current * factor).toFixed(4)));
}

/** 3D 相机距离：区间 [min, max]，放大=拉近（距离×0.78） */
export function nextZoom3D(current: number, delta: number, min: number, max: number): number {
  if (delta === 0) return current;
  const factor = delta > 0 ? 0.78 : 1 / 0.78;
  return Math.max(min, Math.min(max, current * factor));
}
