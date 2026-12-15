/**
 * LLM 可插拔模型层。
 * - LLMProvider: 统一接口，analyze(prompt) 返回已解析、已校验的 AIAnalysisResult
 * - DeepSeekProvider: OpenAI 兼容协议（默认）
 * - MockProvider: 无 API Key 时的开发/测试实现，返回合规结构
 * 通过 LLM_PROVIDER 环境变量切换，业务代码不感知具体供应商。
 */
import type { AIAnalysisResult } from '../../src/ai/types';
import { buildPrompt, validateAnalysisResult, repairResult } from './prompt';
import { sqlite } from '../db/client';
import { decryptSecret } from '../auth/crypto';

export interface LLMProvider {
  /** 供应商标识 */
  readonly id: string;
  /** 对新闻文本做结构化分析 */
  analyze(text: string): Promise<AIAnalysisResult>;
}

/** 通用 OpenAI 兼容实现（DeepSeek / OpenAI / Qwen 均适用） */
class OpenAICompatibleProvider implements LLMProvider {
  readonly id: string;
  private model: string;
  private baseUrl: string;
  readonly apiKey: string; // 暴露给 getProvider 做 Key 变更检测（后台改 Key 即时生效）

  constructor(id: string, opts: { model: string; baseUrl: string; apiKey: string }) {
    this.id = id;
    this.model = opts.model;
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.apiKey = opts.apiKey;
  }

  async analyze(text: string): Promise<AIAnalysisResult> {
    const prompt = buildPrompt(text);
    const resp = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
        temperature: 0.3,
        response_format: { type: 'json_object' },
        max_tokens: 1200,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      throw new Error(`LLM ${this.id} HTTP ${resp.status}: ${detail.slice(0, 200)}`);
    }
    const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = json.choices?.[0]?.message?.content;
    if (!content) throw new Error(`LLM ${this.id} 返回内容为空`);
    const parsed = JSON.parse(content) as unknown;
    const checked = validateAnalysisResult(parsed);
    if (!checked.valid) throw new Error(`LLM ${this.id} 输出不合结构: ${checked.error}`);
    return repairResult(parsed as AIAnalysisResult);
  }
}

/** Mock：无 Key 时开发/测试用，按关键词生成确定性合规结果 */
class MockProvider implements LLMProvider {
  readonly id = 'mock';

  async analyze(text: string): Promise<AIAnalysisResult> {
    const result: AIAnalysisResult = {
      summary: `（模拟分析）针对输入内容「${text.slice(0, 40)}${text.length > 40 ? '…' : ''}」的示例解读`,
      impacts: [],
      newNodes: [],
    };
    const rules: Array<[RegExp, string, 'up' | 'down', 'weak' | 'medium' | 'strong', string]> = [
      [/加息|利率上升|收紧|鹰派/, '美元指数', 'up', 'strong', '美元走强'],
      [/加息|利率上升|收紧|鹰派/, '黄金', 'down', 'medium', '实际利率上行压制金价'],
      [/加息|利率上升|收紧|鹰派/, '美股', 'down', 'medium', '贴现率上升压制估值'],
      [/降息|宽松|降准|鸽派/, 'A股', 'up', 'medium', '流动性改善'],
      [/降息|宽松|降准|鸽派/, '黄金', 'up', 'medium', '实际利率下行支撑金价'],
      [/通胀|cpi|物价/i, '黄金', 'up', 'medium', '抗通胀需求'],
      [/原油|油价|opec/i, '原油', 'up', 'strong', '供给端扰动'],
      [/半导体|芯片|算力|ai/i, '半导体', 'up', 'medium', '产业景气度提升'],
      [/避险|战争|地缘|冲突/, '黄金', 'up', 'strong', '避险需求升温'],
      [/人民币|汇率/, '人民币汇率', 'down', 'weak', '汇率波动'],
      [/btc|比特币|加密/i, 'BTC', 'up', 'medium', '风险偏好上升'],
    ];
    for (const [re, entity, direction, magnitude, reason] of rules) {
      if (re.test(text)) {
        result.impacts.push({ entity, direction, magnitude, reason });
      }
    }
    if (result.impacts.length === 0) {
      result.impacts.push(
        { entity: '美元指数', direction: 'up', magnitude: 'weak', reason: '示例默认影响' },
        { entity: '黄金', direction: 'down', magnitude: 'weak', reason: '示例默认影响' },
      );
    }
    // 去重（同一 entity 保留首个）
    const seen = new Set<string>();
    result.impacts = result.impacts.filter((i) => !seen.has(i.entity) && seen.add(i.entity));
    return result;
  }
}

/**
 * 读取生效的 LLM API Key（V4-T18 接入）：
 * 优先级 = 后台加密存的 Key（app_config.secret:llm）> .env 的 LLM_API_KEY > 空。
 * 后台填入即生效——管理员无需接触解密细节，系统自动AES解密后使用。
 * 解密失败（密钥被换/数据损坏）时回退 .env，不阻断服务。
 */
export function resolveApiKey(): string {
  try {
    const row = sqlite.prepare("SELECT value FROM app_config WHERE key = 'secret:llm'").get() as { value: string } | undefined;
    if (row?.value) {
      const decrypted = decryptSecret(row.value);
      if (decrypted) return decrypted;
      console.warn('[LLM] 后台 Key 解密失败，回退 .env 的 LLM_API_KEY');
    }
  } catch {
    // app_config 表不存在等：静默回退（兼容老库/测试）
  }
  return process.env.LLM_API_KEY || '';
}

/** 按环境变量 + 后台配置创建 provider */
export function createProvider(): LLMProvider {
  const name = (process.env.LLM_PROVIDER || 'deepseek').toLowerCase();
  const apiKey = resolveApiKey();

  if (name === 'mock' || !apiKey) {
    if (!apiKey && name !== 'mock') {
      console.warn('[LLM] 未配置 LLM_API_KEY，自动使用 MockProvider（可正常开发/测试）');
    }
    return new MockProvider();
  }
  if (name === 'deepseek') {
    return new OpenAICompatibleProvider('deepseek', {
      model: process.env.LLM_MODEL || 'deepseek-chat',
      baseUrl: process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1',
      apiKey,
    });
  }
  if (name === 'openai' || name === 'qwen' || name === 'claude-compatible') {
    return new OpenAICompatibleProvider(name, {
      model: process.env.LLM_MODEL || 'gpt-4o-mini',
      baseUrl: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
      apiKey,
    });
  }
  console.warn(`[LLM] 未知 LLM_PROVIDER=${name}，回退 MockProvider`);
  return new MockProvider();
}

/** 单例（进程内复用）；后台改 Key 后自动重建，即时生效 */
let providerInstance: LLMProvider | null = null;
export function getProvider(): LLMProvider {
  const effectiveKey = resolveApiKey();
  const currentKey = providerInstance instanceof OpenAICompatibleProvider ? providerInstance.apiKey : '';
  // Key 变了（后台填入/更换/清除）→ 重建 provider；Mock 无 key 时不重复建
  if (!providerInstance || (effectiveKey !== currentKey && (effectiveKey || currentKey))) {
    providerInstance = createProvider();
  }
  return providerInstance;
}
/** 测试用重置 */
export function resetProvider(): void {
  providerInstance = null;
}
