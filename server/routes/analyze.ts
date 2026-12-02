/**
 * POST /api/analyze — AI 新闻分析（文本 / URL）
 * 请求：{ type: 'text'|'url', content: string }
 * 响应：AIAnalysisResult
 * V2 单次 ≤15s（内部 LLM 12s 超时 + URL 抓取 8s，整体控制在 15s 内）
 */
import { Hono } from 'hono';
import { getProvider } from '../llm/providers';
import { fetchArticleText } from './fetch-url';
import type { AIAnalysisResult, AnalyzeRequest } from '../../src/ai/types';

export const analyzeRoute = new Hono();

analyzeRoute.post('/analyze', async (c) => {
  let body: AnalyzeRequest;
  try {
    body = await c.req.json<AnalyzeRequest>();
  } catch {
    return c.json({ error: '请求体不是合法 JSON' }, 400);
  }
  if (!body || (body.type !== 'text' && body.type !== 'url') || typeof body.content !== 'string' || !body.content.trim()) {
    return c.json({ error: '参数错误：需 { type: "text"|"url", content: string }' }, 400);
  }
  if (body.content.length > 8000) return c.json({ error: '内容过长（上限 8000 字）' }, 400);

  const started = Date.now();
  try {
    let text = body.content.trim();
    if (body.type === 'url') {
      if (!/^https?:\/\//i.test(text)) return c.json({ error: 'URL 需以 http(s):// 开头' }, 400);
      text = await fetchArticleText(text);
    }
    const provider = getProvider();
    const result: AIAnalysisResult = await provider.analyze(text);
    const durationMs = Date.now() - started;
    console.log(`[analyze] type=${body.type} provider=${provider.id} ${durationMs}ms impacts=${result.impacts.length}`);
    return c.json({ ...result, _meta: { provider: provider.id, durationMs } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[analyze] failed:', msg);
    return c.json({ error: `分析失败：${msg}` }, 502);
  }
});
