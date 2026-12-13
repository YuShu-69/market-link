/**
 * 数据库连接。
 * 底层使用 Node 22 内置 node:sqlite（零原生编译依赖），
 * 通过 Drizzle sqlite-proxy 桥接，保留 ORM 抽象与类型安全。
 * 生产切 PostgreSQL 时：替换本文件的 driver，schema 基本可复用。
 */
import { createRequire } from 'node:module';
import { drizzle } from 'drizzle-orm/sqlite-proxy';

// 用 createRequire 动态获取 node:sqlite，规避 Vite/Vitest 对 node: 前缀的静态解析问题
const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
import * as schema from './schema';
import path from 'node:path';
import fs from 'node:fs';

const dbPath = process.env.DATABASE_URL
  ? path.resolve(process.env.DATABASE_URL.replace(/^file:/, ''))
  : path.resolve(process.cwd(), 'server/data/market-link.db');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

/** 原生连接（供建表 / 事务使用） */
export const sqlite = new DatabaseSync(dbPath);
sqlite.exec('PRAGMA journal_mode = WAL;');

/** 建表（幂等）——node:sqlite 无 drizzle-kit migrate 联动，这里直执行 DDL */
export function initDb(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS graph_changes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at INTEGER NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'ai',
      added_nodes TEXT NOT NULL DEFAULT '[]',
      added_edges TEXT NOT NULL DEFAULT '[]',
      modified_nodes TEXT NOT NULL DEFAULT '[]',
      analysis TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS analysis_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at INTEGER NOT NULL,
      input_type TEXT NOT NULL,
      input_content TEXT NOT NULL,
      raw_result TEXT NOT NULL DEFAULT '{}',
      revised_result TEXT NOT NULL DEFAULT '{}',
      applied INTEGER NOT NULL DEFAULT 0,
      change_id INTEGER,
      model TEXT NOT NULL DEFAULT '',
      duration_ms INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS features (
      key TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      handle TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user',
      created_at INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO features (key, enabled, description) VALUES
      ('ai_analysis', 1, 'AI 新闻分析'),
      ('ocr', 0, '图片 OCR（V2.1 开放）'),
      ('realtime_data', 1, '实时行情数据源（V3 已开放）'),
      ('export', 0, '导出分享（产品化阶段开放）'),
      ('data_driven', 1, '数据驱动权重（V3）'),
      ('mixed_mode', 1, '混合权重模式（V3）');
    -- V3：历史行情日线 + 相关性矩阵缓存
    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      node_id TEXT NOT NULL,
      date TEXT NOT NULL,
      close REAL NOT NULL,
      fetched_at INTEGER NOT NULL,
      UNIQUE(node_id, date)
    );
    CREATE INDEX IF NOT EXISTS idx_history_node_date ON history(node_id, date);
    CREATE TABLE IF NOT EXISTS correlation (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      node_a TEXT NOT NULL,
      node_b TEXT NOT NULL,
      r REAL NOT NULL,
      window INTEGER NOT NULL,
      sample_size INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(node_a, node_b, window)
    );
    -- V3-T10：运行参数配置 + 帮助元数据（防误调）
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'system',
      label TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      min_value REAL,
      max_value REAL,
      default_value TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO app_config (key, value, category, label, description, min_value, max_value, default_value, unit, updated_at) VALUES
      ('corr_window', '60', 'system', '相关性窗口', '计算板块关联时参考最近多少个交易日。调大更平滑稳定但反应变慢；调小更敏感但易受噪声干扰。', 20, 120, '60', '日', strftime('%s','now')*1000),
      ('corr_threshold', '0.3', 'system', '相关性阈值', '相关系数绝对值低于此值视为弱关联、不连边。调大只留强关联可能漏掉弱关联；调小关联更全但噪声/误连增多。', 0.2, 0.6, '0.3', '', strftime('%s','now')*1000),
      ('history_days', '250', 'system', '历史回溯', '拉取多少天历史行情用于计算。调大样本更充分但混入较老市场状态；调小更聚焦近期但样本少波动大。', 120, 500, '250', '日', strftime('%s','now')*1000),
      ('alpha', '0.6', 'user-default', '混合 α', '最终权重中「专家规则」的占比，其余为历史数据。调大更信常识规则；调小更信数据统计（相关≠因果）。', 0, 1, '0.6', '', strftime('%s','now')*1000),
      ('refresh_ms', '30000', 'user-default', '刷新频率', '实时模式下拉取行情的时间间隔。调大更省额度更稳但更新滞后；调小更及时但易触发限频。', 5000, 60000, '30000', '毫秒', strftime('%s','now')*1000);
  `);
}

/**
 * Drizzle 实例（sqlite-proxy 桥接 node:sqlite）。
 * 关键：drizzle 的 mapResultRow 按「列索引」访问 row[columnIndex]，
 * 因此 rows 必须是值的数组 [[v1,v2],...]，而非对象数组。
 */
function rowValues(row: unknown): unknown[] {
  if (Array.isArray(row)) return row;
  if (row && typeof row === 'object') return Object.values(row as Record<string, unknown>);
  return [];
}

export const db = drizzle(
  async (sql: string, params: unknown[], method: 'run' | 'all' | 'values' | 'get') => {
    const stmt = sqlite.prepare(sql);
    if (method === 'run') {
      stmt.run(...(params as never[]));
      return { rows: [] };
    }
    if (method === 'get') {
      const row = stmt.get(...(params as never[]));
      return { rows: row ? [rowValues(row)] : [] };
    }
    // all / values：转成按列索引的值数组
    const rows = stmt.all(...(params as never[]));
    return { rows: rows.map(rowValues) };
  },
  { schema },
);
