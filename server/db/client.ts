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
      ('realtime_data', 0, '实时行情数据源'),
      ('export', 0, '导出分享（产品化阶段开放）');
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
