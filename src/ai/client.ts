/**
 * 后端 API 客户端。
 * dev 环境：/api 走 Vite 代理转发到 localhost:3001；
 * 生产环境：通过 VITE_API_BASE 配置后端地址（如 https://api.example.com）。
 */
import type { AIAnalysisResult, AnalyzeRequest } from './types';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') || '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const data = await resp.json().catch(() => ({})) as { error?: string; code?: string };
  if (!resp.ok) {
    const err = new Error(data.error || `HTTP ${resp.status}`) as Error & { code?: string };
    err.code = data.code; // 透传业务错误码（如 QUOTA_EXCEEDED），供 UI 引导
    throw err;
  }
  return data as T;
}

/** AI 分析（文本 / URL） */
export async function analyze(req: AnalyzeRequest): Promise<AIAnalysisResult & { _meta?: { provider: string; durationMs: number } }> {
  return request<AIAnalysisResult & { _meta?: { provider: string; durationMs: number } }>('/api/analyze', {
    method: 'POST',
    body: JSON.stringify(req),
  });
}

/** 拉取自定义变更记录 */
export async function getChanges(): Promise<{ changes: ChangeRecord[] }> {
  return request('/api/graph/custom');
}

/** 保存变更记录 */
export async function saveChange(payload: ChangePayload): Promise<{ ok: boolean; change: ChangeRecord }> {
  return request('/api/graph/custom', { method: 'POST', body: JSON.stringify(payload) });
}

/** 回撤到某记录之前 */
export async function rollbackChange(id: number): Promise<{ ok: boolean; removedIds: number[]; remaining: ChangeRecord[] }> {
  return request('/api/graph/custom/rollback', { method: 'POST', body: JSON.stringify({ id }) });
}

/** 清除单条变更 */
export async function deleteChange(id: number): Promise<{ ok: boolean; removedId: number; remaining: ChangeRecord[] }> {
  return request(`/api/graph/custom/${id}`, { method: 'DELETE' });
}

/** 清空全部自定义数据 */
export async function clearAllChanges(): Promise<{ ok: boolean }> {
  return request('/api/graph/custom', { method: 'DELETE' });
}

/** 上报分析日志 */
export async function postLog(payload: LogPayload): Promise<{ ok: boolean }> {
  return request('/api/analysis/logs', { method: 'POST', body: JSON.stringify(payload) });
}

/** 拉取分析日志 */
export async function getLogs(limit = 50): Promise<{ logs: LogRecord[] }> {
  return request(`/api/analysis/logs?limit=${limit}`);
}

/** 功能开关 */
export async function getFeatures(): Promise<{ features: Record<string, boolean> }> {
  return request('/api/features');
}

/** V3：拉取相关性矩阵（数据驱动权重的来源） */
export async function getWeights(window = 60): Promise<{
  window: number;
  pairs: Array<{ nodeA: string; nodeB: string; r: number; sampleSize: number }>;
}> {
  return request(`/api/weights?window=${window}`);
}

/** V3-T10：运行参数配置（含帮助元数据） */
export interface ConfigItem {
  key: string;
  value: string;
  category: string;
  label: string;
  description: string;
  minValue: number | null;
  maxValue: number | null;
  defaultValue: string;
  unit: string;
  updatedAt: number;
}

export async function getAdminConfig(): Promise<{ items: ConfigItem[]; note: string }> {
  return request('/api/admin/config');
}

// ===== 数据结构（与后端对齐） =====
export interface ChangeRecord {
  id: number;
  createdAt: number;
  summary: string;
  source: string;
  addedNodes: unknown[];
  addedEdges: unknown[];
  modifiedNodes: Array<{ id: string; before: number; after: number }>;
  analysis: unknown;
}

export interface ChangePayload {
  summary?: string;
  source?: string;
  addedNodes?: unknown[];
  addedEdges?: unknown[];
  modifiedNodes?: Array<{ id: string; before: number; after: number }>;
  analysis?: unknown;
}

export interface LogPayload {
  inputType: 'text' | 'url';
  inputContent: string;
  rawResult: unknown;
  revisedResult?: unknown;
  applied?: boolean;
  changeId?: number | null;
  model?: string;
  durationMs?: number;
}

export interface LogRecord {
  id: number;
  createdAt: number;
  inputType: string;
  inputContent: string;
  rawResult: unknown;
  revisedResult: unknown;
  applied: boolean;
  changeId: number | null;
  model: string;
  durationMs: number;
}
