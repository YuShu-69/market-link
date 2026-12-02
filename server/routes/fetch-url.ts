/**
 * URL 正文抓取：给定新闻 URL，抓取并提取可读正文。
 * 轻量实现：限制大小、超时、去脚本样式、提取主要文本。
 */
export async function fetchArticleText(url: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('URL 格式不合法');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('仅支持 http/https');

  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; MarketLinkBot/1.0; +AI analysis)',
      Accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) throw new Error(`抓取失败 HTTP ${resp.status}`);
  const html = await resp.text();
  if (html.length > 2_000_000) throw new Error('页面过大，暂不支持');

  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{2,}/g, '\n');

  // 优先取 paragraphs 中含中文的较长段落
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 20 && /[\u4e00-\u9fa5]/.test(l));
  text = lines.join('\n');
  if (!text) throw new Error('未能从页面提取到正文');
  return text.slice(0, 5000);
}
