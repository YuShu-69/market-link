/**
 * AI 分析相关类型（前后端共享契约）。
 * 后端 server/ 从此处导入，保证前后端结构一致。
 */

/** 影响方向 */
export type ImpactDirection = 'up' | 'down' | 'neutral';
/** 影响强度 */
export type ImpactMagnitude = 'weak' | 'medium' | 'strong';

/** 单条板块影响 */
export interface Impact {
  /** 板块名称（中文显示名，如「美联储」「半导体」） */
  entity: string;
  direction: ImpactDirection;
  magnitude: ImpactMagnitude;
  /** 关联到的现有板块名称数组（用于补边），可选 */
  relatesTo?: string[];
  /** AI 给出的简要理由，可选 */
  reason?: string;
}

/** AI 建议新建的板块 */
export interface NewNodeSuggestion {
  name: string;
  category: string;
  region: 'cn' | 'intl';
  description?: string;
}

/** AI 分析结果（JSON Schema 约束的结构） */
export interface AIAnalysisResult {
  /** 一句话总结 */
  summary: string;
  /** 各板块影响 */
  impacts: Impact[];
  /** 建议新增但脑图中可能不存在的板块 */
  newNodes: NewNodeSuggestion[];
}

/** 分析请求 */
export interface AnalyzeRequest {
  type: 'text' | 'url';
  content: string;
}

/** 强度 → 涨跌幅映射（可在前端配置） */
export const MAGNITUDE_TO_PERCENT: Record<ImpactMagnitude, number> = {
  weak: 0.5,
  medium: 2,
  strong: 5,
};
