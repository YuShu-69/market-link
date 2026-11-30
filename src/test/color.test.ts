import { describe, it, expect } from 'vitest';
import { getNodeColor, getDirectionArrow, getNodeSize } from '../engine/color';
import type { MarketNode, Region } from '../types';

function mk(region: Region, cp: number): MarketNode {
  return { id: 'x', name: 'x', category: 'equity', region, changePercent: cp, isBuiltin: true };
}
function rgb(s: string): [number, number, number] {
  const m = s.match(/(\d+), (\d+), (\d+)/)!;
  return [+m[1], +m[2], +m[3]];
}

describe('配色模块', () => {
  it('国内节点：涨=红（R最高）、跌=绿（G最高）', () => {
    const up = rgb(getNodeColor(mk('cn', 5)));
    const down = rgb(getNodeColor(mk('cn', -5)));
    expect(up[0]).toBeGreaterThan(up[1]);
    expect(up[0]).toBeGreaterThan(up[2]);
    expect(down[1]).toBeGreaterThan(down[0]);
    expect(down[1]).toBeGreaterThan(down[2]);
  });

  it('国际节点：涨=蓝（B最高）、跌=红（R最高）', () => {
    const up = rgb(getNodeColor(mk('intl', 5)));
    const down = rgb(getNodeColor(mk('intl', -5)));
    expect(up[2]).toBeGreaterThan(up[0]);
    expect(up[2]).toBeGreaterThan(up[1]);
    expect(down[0]).toBeGreaterThan(down[1]);
    expect(down[0]).toBeGreaterThan(down[2]);
  });

  it('0 附近为中性灰（三通道相等）', () => {
    const c = rgb(getNodeColor(mk('cn', 0)));
    expect(c[0]).toBe(c[1]);
    expect(c[1]).toBe(c[2]);
  });

  it('幅度越大颜色越深、节点越大', () => {
    const small = rgb(getNodeColor(mk('cn', 1)));
    const big = rgb(getNodeColor(mk('cn', 5)));
    expect(big[0] - big[1]).toBeGreaterThan(small[0] - small[1]);
    expect(getNodeSize(mk('cn', 5))).toBeGreaterThan(getNodeSize(mk('cn', 1)));
  });

  it('方向箭头双重编码', () => {
    expect(getDirectionArrow(2)).toBe('↑');
    expect(getDirectionArrow(-2)).toBe('↓');
    expect(getDirectionArrow(0)).toBe('–');
  });
});
