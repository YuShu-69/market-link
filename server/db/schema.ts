/**
 * 数据库表结构（Drizzle schema）。
 * 采用 SQLite 语法定义；生产切 PostgreSQL 时仅需替换 driver 与少量类型调整。
 * V2 表：变更记录、分析日志、功能开关、用户占位。
 */
import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

/** AI 应用产生的图变更记录（含新增节点/边快照），支持跨会话回撤/清除 */
export const graphChanges = sqliteTable('graph_changes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),           // V4-T5 数据隔离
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
  userId: integer('user_id'),           // V4-T5 数据隔离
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

/**
 * 用户表（V4 重构）。
 * 角色：guest(不入库) / user / member / admin；状态：active / banned。
 * tokenVersion 递增使旧 JWT 立即失效（封禁/改密时）。
 */
export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('user'),     // user | member | admin
  status: text('status').notNull().default('active'),// active | banned
  tokenVersion: integer('token_version').notNull().default(0),
  nickname: text('nickname').notNull().default(''),
  mustChangePassword: integer('must_change_password').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  lastLoginAt: integer('last_login_at'),
});

// ===== V4 新增表 =====

/** 会员订阅：月/季/年档位 + 到期时间 */
export const memberships = sqliteTable('memberships', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  level: text('level').notNull(),        // month | quarter | year
  expiresAt: integer('expires_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
  remindedAt: integer('reminded_at'),    // 到期前提醒发送时间（防重复）
});

/** 卡密：批量生成/导入/作废/兑换（兑换叠加时长） */
export const cards = sqliteTable('cards', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: text('code').notNull().unique(),
  type: text('type').notNull(),          // month | quarter | year
  status: text('status').notNull().default('unused'), // unused | used | void
  batchId: text('batch_id').notNull().default(''),
  usedBy: integer('used_by'),
  usedAt: integer('used_at'),
  createdBy: integer('created_by'),
  createdAt: integer('created_at').notNull(),
});

/** 公告：草稿/发布 + 有效期 */
export const announcements = sqliteTable('announcements', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  content: text('content').notNull(),
  status: text('status').notNull().default('draft'), // draft | published
  /** 公告分类：important=重要公告（首页横幅轮播） / info=站内信息（通知中心收纳） */
  category: text('category').notNull().default('important'),
  publishedAt: integer('published_at'),
  expiresAt: integer('expires_at'),
  createdBy: integer('created_by'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/** 用户私有通知（V4-T14 会员到期提醒等）：每人独立，不混入全局公告 */
export const userNotices = sqliteTable('user_notices', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  read: integer('read').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});

/** 日志：登录/操作/AI 调用审计 */
export const logs = sqliteTable('logs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id'),
  type: text('type').notNull(),          // login | operation | ai
  action: text('action').notNull(),
  detail: text('detail').notNull().default(''),
  ip: text('ip').notNull().default(''),
  createdAt: integer('created_at').notNull(),
});

/** 访问埋点：PV/UV（UV 按 ip/用户按天去重） */
export const visits = sqliteTable('visits', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  path: text('path').notNull(),
  ip: text('ip').notNull().default(''),
  userId: integer('user_id'),
  createdAt: integer('created_at').notNull(),
});

/** 支付订单占位（微信支付 V4 后对接） */
export const paymentOrders = sqliteTable('payment_orders', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  plan: text('plan').notNull(),          // month | quarter | year
  amount: real('amount').notNull(),
  status: text('status').notNull().default('pending'), // pending | paid | cancelled
  channel: text('channel').notNull().default('wechat'),
  paidAt: integer('paid_at'),
  createdAt: integer('created_at').notNull(),
});

/** 用户自定义行情源（会员功能，api_key 加密存储） */
export const userDatasources = sqliteTable('user_datasources', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  sourceId: text('source_id').notNull(),
  adapterType: text('adapter_type').notNull(),
  baseUrl: text('base_url').notNull().default(''),
  apiKeyEncrypted: text('api_key_encrypted').notNull().default(''),
  enabled: integer('enabled').notNull().default(1),
  createdAt: integer('created_at').notNull(),
});

/** AI 每日调用计数（自然日 0 点重置，后端计数不可前端篡改） */
export const aiUsage = sqliteTable('ai_usage', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  date: text('date').notNull(),          // YYYY-MM-DD
  count: integer('count').notNull().default(0),
});

/** 登录失败计数 / 锁定（防暴力破解） */
export const loginAttempts = sqliteTable('login_attempts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  key: text('key').notNull().unique(),   // ip 或 username
  failures: integer('failures').notNull().default(0),
  lockedUntil: integer('locked_until'),
  updatedAt: integer('updated_at').notNull(),
});

// ===== V3 新增表 =====

/** 历史行情日线（V3-T4）：node_id + date 唯一 */
export const history = sqliteTable('history', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nodeId: text('node_id').notNull(),
  date: text('date').notNull(),       // YYYY-MM-DD
  close: real('close').notNull(),
  fetchedAt: integer('fetched_at').notNull(),
});

/** 相关性矩阵缓存（V3-T5）：每对节点一个窗口的相关系数 */
export const correlation = sqliteTable('correlation', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  nodeA: text('node_a').notNull(),
  nodeB: text('node_b').notNull(),
  r: real('r').notNull(),             // Pearson 相关系数 [-1,1]
  window: integer('window').notNull(),// 计算窗口（交易日）
  sampleSize: integer('sample_size').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

/**
 * 运行参数配置（V3-T10）：所有可调参数 + 帮助元数据。
 * 系统级参数管理员在后台改；用户级覆盖存 localStorage 不入库。
 */
export const appConfig = sqliteTable('app_config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  category: text('category').notNull().default('system'), // system | user-default
  label: text('label').notNull().default(''),
  description: text('description').notNull().default(''),
  minValue: real('min_value'),
  maxValue: real('max_value'),
  defaultValue: text('default_value').notNull().default(''),
  unit: text('unit').notNull().default(''),
  updatedAt: integer('updated_at').notNull(),
});
