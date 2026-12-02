/**
 * 结构化提示词 + 输出校验。
 * 用 JSON 约束提示模型仅输出 {summary, impacts[], newNodes[]}，
 * 枚举字段严格校验，任一非法值拒绝并交由上层重试/报错。
 */
import type { AIAnalysisResult, ImpactDirection, ImpactMagnitude } from '../../src/ai/types';

const CATEGORIES = [
  'equity', 'bond', 'fx', 'precious_metal', 'industrial_metal',
  'energy', 'policy', 'finance', 'crypto', 'sector',
];
const REGIONS = ['cn', 'intl'];
const DIRECTIONS: ImpactDirection[] = ['up', 'down', 'neutral'];
const MAGNITUDES: ImpactMagnitude[] = ['weak', 'medium', 'strong'];

/** 系统提示词（注入枚举与映射规则） */
export const SYSTEM_PROMPT = `你是金融市场关联分析助手。请把一条新闻翻译成"对哪些板块构成利好/利空"的结构化 JSON。

严格只输出一个 JSON 对象，不要任何解释文字、不要 markdown 代码块，格式如下：
{
  "summary": "一句话概括这条新闻（中文）",
  "impacts": [
    {"entity": "板块名称（中文，如 美联储/黄金/半导体/A股/BTC）", "direction": "up|down|neutral", "magnitude": "weak|medium|strong", "relatesTo": ["相关板块名称"], "reason": "简要理由"}
  ],
  "newNodes": [
    {"name": "板块名称", "category": "枚举值之一", "region": "cn|intl", "description": "一句话释义"}
  ]
}

规则：
1. direction：up=利好/上涨，down=利空/下跌，neutral=影响中性（此时 magnitude 用 weak）。
2. magnitude：weak=轻微影响，medium=中等影响，strong=强烈影响。
3. category 只能是这些值：${CATEGORIES.join(' / ')}。region 只能是 cn（中国相关）或 intl（国际）。
4. impacts 最多 8 条，重点列出受直接影响最明确的板块。entity 用最标准的中文板块名。
5. newNodes 仅当该板块明显不在常见板块列表中时填写；常见板块（如黄金、美元指数、A股、美股、BTC、原油、半导体、美联储）不要放 newNodes。
6. 不要编造具体点位或预测数字，只做方向判断。
7. 输出必须是合法 JSON。`.trim();

export function buildPrompt(text: string): { system: string; user: string } {
  return {
    system: SYSTEM_PROMPT,
    user: `请分析以下新闻：\n\n${text.slice(0, 4000)}`,
  };
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/** 校验模型输出是否符合 AIAnalysisResult 结构（含枚举） */
export function validateAnalysisResult(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object') return { valid: false, error: '顶层不是对象' };
  const o = raw as Record<string, unknown>;
  if (typeof o.summary !== 'string' || !o.summary.trim()) return { valid: false, error: 'summary 缺失' };
  if (!Array.isArray(o.impacts)) return { valid: false, error: 'impacts 不是数组' };
  if (o.impacts.length > 20) return { valid: false, error: 'impacts 超过 20 条' };
  for (const [i, item] of o.impacts.entries()) {
    if (!item || typeof item !== 'object') return { valid: false, error: `impacts[${i}] 不是对象` };
    const im = item as Record<string, unknown>;
    if (typeof im.entity !== 'string' || !im.entity.trim()) return { valid: false, error: `impacts[${i}].entity 缺失` };
    if (!DIRECTIONS.includes(im.direction as ImpactDirection)) return { valid: false, error: `impacts[${i}].direction 非法: ${im.direction}` };
    if (!MAGNITUDES.includes(im.magnitude as ImpactMagnitude)) return { valid: false, error: `impacts[${i}].magnitude 非法: ${im.magnitude}` };
    if (im.relatesTo !== undefined && (!Array.isArray(im.relatesTo) || im.relatesTo.some((r) => typeof r !== 'string'))) {
      return { valid: false, error: `impacts[${i}].relatesTo 非法` };
    }
  }
  if (o.newNodes !== undefined && !Array.isArray(o.newNodes)) return { valid: false, error: 'newNodes 不是数组' };
  for (const [i, item] of (Array.isArray(o.newNodes) ? o.newNodes : []).entries()) {
    const nn = item as Record<string, unknown>;
    if (!nn || typeof nn !== 'object' || typeof nn.name !== 'string') return { valid: false, error: `newNodes[${i}].name 缺失` };
    if (!CATEGORIES.includes(nn.category as string)) return { valid: false, error: `newNodes[${i}].category 非法: ${nn.category}` };
    if (!REGIONS.includes(nn.region as string)) return { valid: false, error: `newNodes[${i}].region 非法: ${nn.region}` };
  }
  return { valid: true };
}

/** 规整结果：补齐缺省字段、去重、截断 */
export function repairResult(raw: AIAnalysisResult): AIAnalysisResult {
  const impacts = raw.impacts.slice(0, 8).map((i) => ({
    entity: i.entity.trim(),
    direction: DIRECTIONS.includes(i.direction) ? i.direction : ('neutral' as const),
    magnitude: MAGNITUDES.includes(i.magnitude) ? i.magnitude : ('weak' as const),
    ...(Array.isArray(i.relatesTo) ? { relatesTo: i.relatesTo.slice(0, 6) } : {}),
    ...(typeof i.reason === 'string' ? { reason: i.reason.slice(0, 100) } : {}),
  }));
  const seen = new Set<string>();
  const unique = impacts.filter((i) => !seen.has(i.entity) && seen.add(i.entity));
  const newNodes = (raw.newNodes || []).slice(0, 10).map((n) => ({
    name: n.name.trim(),
    category: CATEGORIES.includes(n.category) ? n.category : 'sector',
    region: REGIONS.includes(n.region) ? n.region : 'intl',
    ...(n.description ? { description: n.description.slice(0, 200) } : {}),
  }));
  return { summary: raw.summary.trim().slice(0, 300), impacts: unique, newNodes };
}
