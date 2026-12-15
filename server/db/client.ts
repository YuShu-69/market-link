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
    -- V4-T1：users 表（完整结构）。不在此 DROP——迁移旧表由 migrateUsersSchema() 条件处理，
    -- 避免每次启动都重建导致用户丢失。默认管理员由 auth/bootstrap.ts 幂等插入。
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      token_version INTEGER NOT NULL DEFAULT 0,
      nickname TEXT NOT NULL DEFAULT '',
      must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_login_at INTEGER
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
    -- V4 会员定价与购买引导（管理员后台可改，即时生效）
    INSERT OR IGNORE INTO app_config (key, value, category, label, description, min_value, max_value, default_value, unit, updated_at) VALUES
      ('price_month', '29.9', 'pricing', '月度会员价格', '会员购买页展示的月度价格（元）。修改后前端展示即时更新。', 0, 9999, '29.9', '元', strftime('%s','now')*1000),
      ('price_quarter', '59.9', 'pricing', '季度会员价格', '会员购买页展示的季度价格（元）。修改后前端展示即时更新。', 0, 9999, '59.9', '元', strftime('%s','now')*1000),
      ('price_year', '199', 'pricing', '年度会员价格', '会员购买页展示的年度价格（元）。修改后前端展示即时更新。', 0, 9999, '199', '元', strftime('%s','now')*1000),
      ('contact_wechat', '', 'pricing', '购买联系微信', '会员购买页展示的微信号，用户加此微信购买卡密。填写后即刻展示。', NULL, NULL, '', '', strftime('%s','now')*1000),
      ('wechat_qrcode', '', 'asset', '作者微信二维码', '会员购买页展示的二维码图片（base64 data URL）。由管理后台上传，留空则展示内置默认二维码。', NULL, NULL, '', '', strftime('%s','now')*1000);
    -- V4 站点法律信息：页脚版权与备案号（管理员后台可改，公开读取）
    INSERT OR IGNORE INTO app_config (key, value, category, label, description, min_value, max_value, default_value, unit, updated_at) VALUES
      ('site_copyright', '© 2026 夜楚阁网络科技 版权所有', 'legal', '版权信息', '网站页脚展示的版权文字。留空则不显示。', NULL, NULL, '© 2026 夜楚阁网络科技 版权所有', '', strftime('%s','now')*1000),
      ('site_icp', '', 'legal', 'ICP 备案号', '网站页脚展示的 ICP 备案号（如「粤ICP备XXXXXXXX号」）。留空则不显示。', NULL, NULL, '', '', strftime('%s','now')*1000),
      ('site_icp_link', 'https://beian.miit.gov.cn', 'legal', '备案查询链接', '点击备案号跳转的官方查询地址，默认工信部备案系统。留空则备案号不可点击。', NULL, NULL, 'https://beian.miit.gov.cn', '', strftime('%s','now')*1000);

    -- ===== V4-T1：会员/运营/安全表 =====
    CREATE TABLE IF NOT EXISTS memberships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      level TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      reminded_at INTEGER
    );
    -- 唯一索引：会员兑换的 UPSERT（ON CONFLICT user_id）依赖此约束，一人一条会员记录
    DROP INDEX IF EXISTS idx_memberships_user;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);
    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'unused',
      batch_id TEXT NOT NULL DEFAULT '',
      used_by INTEGER,
      used_at INTEGER,
      created_by INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      category TEXT NOT NULL DEFAULT 'important',
      published_at INTEGER,
      expires_at INTEGER,
      created_by INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_user_notices_user ON user_notices(user_id, created_at);
    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      type TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_logs_user_type ON logs(user_id, type, created_at);
    CREATE TABLE IF NOT EXISTS visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT NOT NULL,
      ip TEXT NOT NULL DEFAULT '',
      user_id INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_visits_created ON visits(created_at);
    CREATE TABLE IF NOT EXISTS payment_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan TEXT NOT NULL,
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      channel TEXT NOT NULL DEFAULT 'wechat',
      paid_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_datasources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      source_id TEXT NOT NULL,
      adapter_type TEXT NOT NULL,
      base_url TEXT NOT NULL DEFAULT '',
      api_key_encrypted TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id, date)
    );
    CREATE TABLE IF NOT EXISTS login_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      failures INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER,
      updated_at INTEGER NOT NULL
    );
    -- 业务表补 user_id（数据隔离 T5）：SQLite ADD COLUMN 幂等由迁移脚本处理
  `);
  migrateUsersSchema();
  migrateAddUserId();
  migrateAnnouncementCategory();
  migrateOwnerAttribution();
}

/** V4-T5：存量业务数据 user_id 为 NULL 的归到初始管理员（历史数据可视，且实现隔离后仍能读到） */
export function migrateOwnerAttribution(): void {
  try {
    const admin = sqlite.prepare("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1").get() as { id: number } | undefined;
    if (!admin) return; // 管理员尚未初始化（bootstrap 稍后创建），下次启动再迁移
    for (const t of ['graph_changes', 'analysis_logs']) {
      sqlite.prepare(`UPDATE ${t} SET user_id = ? WHERE user_id IS NULL`).run(admin.id);
    }
  } catch (err) {
    console.warn('[db] 历史数据归属迁移失败:', err instanceof Error ? err.message : err);
  }
}

/** V4 优化：存量库 announcements 补 category 列（默认 important，兼容旧公告） */
function migrateAnnouncementCategory(): void {
  try {
    const cols = sqlite.prepare('PRAGMA table_info(announcements)').all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === 'category')) {
      sqlite.exec("ALTER TABLE announcements ADD COLUMN category TEXT NOT NULL DEFAULT 'important'");
      console.log('[db] announcements 已补 category 列');
    }
  } catch (err) {
    console.warn('[db] announcements 补 category 失败:', err instanceof Error ? err.message : err);
  }
}

/**
 * users 表从 V2 占位结构迁移到 V4 结构（幂等，只在检测到旧结构时执行）。
 * 旧表：id/handle/display_name/role/created_at；新表：username/email/password_hash/...
 * - 旧表为空：直接 DROP 重建（V2 占位无真实数据）
 * - 旧表有数据：ALTER 渐进加列 + 迁移 handle->username（保留数据）
 */
function migrateUsersSchema(): void {
  try {
    const cols = sqlite.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    const names = cols.map((c) => c.name);
    const isOld = names.includes('handle') && !names.includes('username');
    if (!isOld) return; // 已是新结构或无需迁移

    const count = (sqlite.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
    if (count === 0) {
      sqlite.exec(`DROP TABLE users;
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT NOT NULL UNIQUE,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'user',
          status TEXT NOT NULL DEFAULT 'active',
          token_version INTEGER NOT NULL DEFAULT 0,
          nickname TEXT NOT NULL DEFAULT '',
          must_change_password INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          last_login_at INTEGER
        );`);
      console.log('[db] users 表已从 V2 占位结构迁移到 V4 结构（旧表为空）');
    } else {
      // 有历史数据：渐进 ALTER（不丢数据）
      sqlite.exec(`
        ALTER TABLE users ADD COLUMN username TEXT;
        ALTER TABLE users ADD COLUMN email TEXT;
        ALTER TABLE users ADD COLUMN password_hash TEXT;
        ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'active';
        ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 0;
        ALTER TABLE users ADD COLUMN nickname TEXT DEFAULT '';
        ALTER TABLE users ADD COLUMN must_change_password INTEGER DEFAULT 0;
        ALTER TABLE users ADD COLUMN updated_at INTEGER;
        ALTER TABLE users ADD COLUMN last_login_at INTEGER;
      `);
      sqlite.exec("UPDATE users SET username = handle WHERE username IS NULL OR username = '';");
      console.log('[db] users 表已渐进迁移（保留历史数据）');
    }
  } catch (err) {
    console.warn('[db] users 迁移失败:', err instanceof Error ? err.message : err);
  }
}

/** 为 V2/V3 业务表补 user_id 列（幂等：检测列不存在才 ALTER） */
function migrateAddUserId(): void {
  const tables = ['graph_changes', 'analysis_logs'];
  for (const t of tables) {
    try {
      const cols = sqlite.prepare(`PRAGMA table_info(${t})`).all() as Array<{ name: string }>;
      if (!cols.some((c) => c.name === 'user_id')) {
        sqlite.exec(`ALTER TABLE ${t} ADD COLUMN user_id INTEGER`);
      }
    } catch (err) {
      console.warn(`[db] ${t} 补 user_id 失败:`, err instanceof Error ? err.message : err);
    }
  }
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
