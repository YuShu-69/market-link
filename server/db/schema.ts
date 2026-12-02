/**
 * 数据库表结构（Drizzle schema）。
 * 采用 SQLite 语法定义；生产切 PostgreSQL 时仅需替换 driver 与少量类型调整。
 * V2 表：变更记录、分析日志、功能开关、用户占位。
 */
import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

/** AI 应用产生的图变更记录（含新增节点/边快照），支持跨会话回撤/清除 */
export const graphChanges = sqliteTable('graph_changes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  createdAt: integer('created_at').notNull(),
  /** 分析摘要，便于日志查看 */
  summary: text('summary').notNull().default(''),
  /** 来源：ai / user */
  source: text('source').notNull().default('ai'),
  /** 新增节点快照 JSON: MarketNode[] */
  addedNodes: text('added_nodes').notNull().default('[]'),
  /** 新增边快照 JSON: MarketEdge[] */
  addedEdges: text('added_edges').notNull().default('[]'),
  /** 被修改节点快照 JSON: { id, before, after }[]（before/after 为 changePercent） */
  modifiedNodes: text('modified_nodes').notNull().default('[]'),
  /** 原始分析结果 JSON: AIAnalysisResult */
  analysis: text('analysis').notNull().default('{}'),
});

/** 分析日志：每次 AI 分析（输入、原始输出、用户修正、最终应用结果） */
export const analysisLogs = sqliteTable('analysis_logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  createdAt: integer('created_at').notNull(),
  /** 输入类型 text / url */
  inputType: text('input_type').notNull(),
  /** 输入内容（url 为原始 url） */
  inputContent: text('input_content').notNull(),
  /** 原始 AI 输出 JSON */
  rawResult: text('raw_result').notNull().default('{}'),
  /** 用户修正后的 JSON（未修正则同 rawResult） */
  revisedResult: text('revised_result').notNull().default('{}'),
  /** 是否应用到脑图 0/1 */
  applied: integer('applied').notNull().default(0),
  /** 关联的变更记录 id（若已应用） */
  changeId: integer('change_id'),
  /** 使用的模型标识 */
  model: text('model').notNull().default(''),
  /** 耗时毫秒 */
  durationMs: integer('duration_ms').notNull().default(0),
});

/** 功能开关（V2 预留，产品化阶段生效） */
export const features = sqliteTable('features', {
  key: text('key').primaryKey(),
  enabled: integer('enabled').notNull().default(1),
  description: text('description').notNull().default(''),
});

/** 用户占位表（V2 仅定义结构，鉴权逻辑后置到 V4） */
export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  handle: text('handle').notNull().unique(),
  displayName: text('display_name').notNull().default(''),
  /** 角色占位：user / member / admin（V4 落地） */
  role: text('role').notNull().default('user'),
  createdAt: integer('created_at').notNull(),
});
