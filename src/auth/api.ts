/** 认证 API 客户端（V4-T8） */
import type { AuthUser } from '../store/authStore';

export interface AuthResult {
  ok: boolean;
  error?: string;
  user?: AuthUser;
  requireRelogin?: boolean;
}

async function post(path: string, body: unknown): Promise<AuthResult> {
  const res = await fetch(`/api/auth${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({})) as AuthResult & { message?: string };
  return { ...data, error: data.error || (res.ok ? undefined : data.message || '请求失败') };
}

export const authApi = {
  login: (account: string, password: string) => post('/login', { account, password }),
  register: (username: string, email: string, password: string) => post('/register', { username, email, password }),
  logout: () => post('/logout', {}),
  changePassword: (oldPassword: string, newPassword: string, email: string) => post('/change-password', { oldPassword, newPassword, email }),
  forgotPassword: (email: string, originalPassword: string, newPassword: string) =>
    post('/forgot-password', { email, originalPassword, newPassword }),
};
