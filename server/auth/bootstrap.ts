/**
 * 默认管理员初始化（V4-T1）。
 *
 * 账号 admin / 初始密码 admin（按用户要求账号密码一样），密码 bcrypt 哈希入库。
 * must_change_password=1 —— 前端首次登录引导修改密码（T4 提供改密接口）。
 * 仅在 users 表无 admin 时插入，幂等。
 */
import { sqlite } from '../db/client';
import { hashPassword } from './crypto';

export interface BootstrapResult {
  created: boolean;
  username: string;
  note: string;
}

/** 确保默认管理员存在（幂等） */
export async function ensureDefaultAdmin(): Promise<BootstrapResult> {
  const existing = sqlite.prepare("SELECT id FROM users WHERE username = 'admin'").get() as { id: number } | undefined;
  if (existing) {
    return { created: false, username: 'admin', note: '默认管理员已存在' };
  }
  const now = Date.now();
  const hash = await hashPassword('admin');
  sqlite.prepare(`
    INSERT INTO users (username, email, password_hash, role, status, token_version, nickname, must_change_password, created_at, updated_at)
    VALUES (?, ?, ?, 'admin', 'active', 0, '管理员', 1, ?, ?)
  `).run('admin', 'admin@marketlink.local', hash, now, now);
  console.log('[bootstrap] 默认管理员已创建：admin（初始密码 admin，首次登录请修改）');
  return {
    created: true,
    username: 'admin',
    note: '初始密码 admin，must_change_password=1，请登录后立即修改',
  };
}
