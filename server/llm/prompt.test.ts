import { describe, it, expect } from 'vitest';
import { validateAnalysisResult, repairResult, buildPrompt } from './prompt';
import type { AIAnalysisResult } from '../../src/ai/types';

describe('LLM 结构化输出校验', () => {
  it('接受合规结果', () => {
    const raw = {
      summary: '美联储加息，美元走强',
      impacts: [
        { entity: '美元指数', direction: 'up', magnitude: 'strong', relatesTo: ['黄金'] },
        { entity: '黄金', direction: 'down', magnitude: 'medium' },
      ],
      newNodes: [],
    };
    expect(validateAnalysisResult(raw).valid).toBe(true);
  });

  it('拒绝非法枚举 direction', () => {
    const raw = { summary: 'x', impacts: [{ entity: '黄金', direction: 'sideways', magnitude: 'weak' }], newNodes: [] };
    const v = validateAnalysisResult(raw);
    expect(v.valid).toBe(false);
    expect(v.error).toContain('direction');
  });

  it('拒绝非法 magnitude 与缺失 entity', () => {
    expect(validateAnalysisResult({ summary: 'x', impacts: [{ entity: 'A', direction: 'up', magnitude: 'huge' }] }).valid).toBe(false);
    expect(validateAnalysisResult({ summary: 'x', impacts: [{ direction: 'up', magnitude: 'weak' }] }).valid).toBe(false);
  });

  it('拒绝 impacts 非数组与 summary 缺失', () => {
    expect(validateAnalysisResult({ summary: 'x', impacts: 'bad' }).valid).toBe(false);
    expect(validateAnalysisResult({ impacts: [] }).valid).toBe(false);
  });

  it('拒绝非法 newNodes category/region', () => {
    const base = { summary: 'x', impacts: [] };
    expect(validateAnalysisResult({ ...base, newNodes: [{ name: 'X', category: 'unknown', region: 'cn' }] }).valid).toBe(false);
    expect(validateAnalysisResult({ ...base, newNodes: [{ name: 'X', category: 'sector', region: 'mars' }] }).valid).toBe(false);
  });

  it('修复结果：截断 8 条、去重、补齐缺省', () => {
    const raw = {
      summary: '  测试摘要  ',
      impacts: [
        { entity: '黄金', direction: 'up', magnitude: 'weak' },
        { entity: '黄金', direction: 'down', magnitude: 'strong' }, // 重复
        { entity: '美元', direction: 'invalid', magnitude: 'invalid' } as never,
      ],
      newNodes: [{ name: '新板块', category: 'bad', region: 'bad' } as never],
    };
    const fixed = repairResult(raw as unknown as AIAnalysisResult);
    expect(fixed.summary).toBe('测试摘要');
    expect(fixed.impacts).toHaveLength(2); // 去重后 2 条
    expect(fixed.impacts[1].direction).toBe('neutral'); // 非法值被修正
    expect(fixed.newNodes[0].category).toBe('sector');
    expect(fixed.newNodes[0].region).toBe('intl');
  });

  it('提示词包含枚举与 JSON 结构约束', () => {
    const p = buildPrompt('加息新闻');
    expect(p.system).toContain('summary');
    expect(p.system).toContain('impacts');
    expect(p.system).toContain('newNodes');
    expect(p.system).toContain('weak|medium|strong');
    expect(p.user).toContain('加息新闻');
  });
});
