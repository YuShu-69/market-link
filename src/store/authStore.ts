/**
 * 认证状态（V4-T8）：从后端 /api/auth/me 拉取登录态，供路由守卫与 UI 使用。
 * Cookie(httpOnly) 由后端管理，前端只存「用户视图」，不碰 token。
 */
import { create } from 'zustand';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: 'user' | 'member' | 'admin';
  nickname: string;
  mustChangePassword: boolean;
  emailMasked: string;
}

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  resolved: boolean; // 是否已完成首次 /auth/me 探测
  refresh: () => Promise<AuthUser | null>;
  setUser: (u: AuthUser | null) => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: false,
  resolved: false,

  refresh: async () => {
    set({ loading: true });
    try {
      const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
      const data = await res.json() as { authenticated: boolean; user?: AuthUser };
      const user = data.authenticated && data.user ? data.user : null;
      set({ user, loading: false, resolved: true });
      return user;
    } catch {
      set({ user: null, loading: false, resolved: true });
      return null;
    }
  },

  setUser: (user) => set({ user }),

  logout: async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch { /* ignore */ }
    set({ user: null });
  },
}));
