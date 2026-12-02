import { describe, it, expect, afterEach } from 'vitest';
import { createProvider, resetProvider } from './providers';
import { validateAnalysisResult } from './prompt';

describe('LLM Provider 可插拔', () => {
  afterEach(() => {
    resetProvider();
    delete process.env.LLM_PROVIDER;
    delete process.env.LLM_API_KEY;
  });

  it('无 API Key 时自动使用 Mock', () => {
    delete process.env.LLM_API_KEY;
    process.env.LLM_PROVIDER = 'deepseek';
    expect(createProvider().id).toBe('mock');
  });

  it('显式 mock 使用 Mock', () => {
    process.env.LLM_PROVIDER = 'mock';
    expect(createProvider().id).toBe('mock');
  });

  it('有 Key + deepseek 使用 DeepSeek provider', () => {
    process.env.LLM_PROVIDER = 'deepseek';
    process.env.LLM_API_KEY = 'sk-test';
    expect(createProvider().id).toBe('deepseek');
  });

  it('Mock 输出符合结构且能识别加息新闻', async () => {
    process.env.LLM_PROVIDER = 'mock';
    const p = createProvider();
    const result = await p.analyze('美联储宣布加息25个基点，黄金承压');
    expect(validateAnalysisResult(result).valid).toBe(true);
    const entities = result.impacts.map((i) => i.entity);
    expect(entities).toContain('美元指数');
    expect(entities).toContain('黄金');
    expect(result.impacts.find((i) => i.entity === '美元指数')?.direction).toBe('up');
    expect(result.impacts.find((i) => i.entity === '黄金')?.direction).toBe('down');
  });

  it('Mock 对未知输入也给合规结果', async () => {
    process.env.LLM_PROVIDER = 'mock';
    const result = await createProvider().analyze('完全无关的一句话');
    expect(result.impacts.length).toBeGreaterThan(0);
    expect(validateAnalysisResult(result).valid).toBe(true);
  });
});
