import { describe, it, expect } from 'vitest';
import { buildTracePath } from '../engine/trace';
import type { TraceStep } from '../types';

function step(nodeId: string, parentId: string, contribution = 1): TraceStep {
  return { nodeId, parentId, edgeId: `e_${parentId}_${nodeId}`, contribution, depth: 1 };
}

describe('buildTracePath 溯源链防环', () => {
  it('正常链：a -> b -> c', () => {
    const traces = {
      c: [step('c', 'b', 2)],
      b: [step('b', 'a', 1)],
      a: [],
    };
    const paths = buildTracePath('c', traces);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths[0]).toContain('a');
    expect(paths[0]).toContain('b');
    expect(paths[0]).toContain('c');
  });

  it('双向环：a <-> b 不栈溢出', () => {
    const traces = {
      a: [step('a', 'b')],
      b: [step('b', 'a')],
    };
    expect(() => buildTracePath('a', traces)).not.toThrow();
    const paths = buildTracePath('a', traces);
    expect(Array.isArray(paths)).toBe(true);
    expect(paths.length).toBeLessThanOrEqual(5);
  });

  it('自环：a -> a 不栈溢出', () => {
    const traces = { a: [step('a', 'a')] };
    expect(() => buildTracePath('a', traces)).not.toThrow();
  });

  it('长环超过深度上限也能终止', () => {
    const traces: Record<string, TraceStep[]> = {};
    for (let i = 0; i < 30; i++) traces[`n${i}`] = [step(`n${i}`, `n${(i + 1) % 30}`)];
    expect(() => buildTracePath('n0', traces)).not.toThrow();
    expect(buildTracePath('n0', traces).length).toBeLessThanOrEqual(5);
  });

  it('空 traces 返回空数组', () => {
    expect(buildTracePath('x', {})).toEqual([]);
  });
});
