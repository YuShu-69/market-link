import { describe, it, expect } from 'vitest';
import { nextZoom2D, nextZoom3D } from '../engine/zoom';

describe('nextZoom2D 2D 缩放级别计算', () => {
  it('放大 ×1.25、缩小 ÷1.25', () => {
    expect(nextZoom2D(1, 1)).toBe(1.25);
    expect(nextZoom2D(1, -1)).toBe(0.8);
  });
  it('钳制在 [0.2, 3]', () => {
    expect(nextZoom2D(2.9, 1)).toBe(3);
    expect(nextZoom2D(0.21, -1)).toBe(0.2);
  });
  it('delta=0 返回原值（交给重置逻辑处理）', () => {
    expect(nextZoom2D(1.37, 0)).toBe(1.37);
  });
});

describe('nextZoom3D 相机距离计算', () => {
  it('放大拉近（距离×0.78）、缩小拉远', () => {
    expect(nextZoom3D(300, 1, 60, 800)).toBeCloseTo(234);
    expect(nextZoom3D(300, -1, 60, 800)).toBeCloseTo(300 / 0.78);
  });
  it('钳制在 [min, max]', () => {
    expect(nextZoom3D(65, -1, 60, 800)).toBeGreaterThanOrEqual(60);
    expect(nextZoom3D(790, 1, 60, 800)).toBeLessThanOrEqual(800);
  });
  it('delta=0 返回原值', () => {
    expect(nextZoom3D(300, 0, 60, 800)).toBe(300);
  });
});
