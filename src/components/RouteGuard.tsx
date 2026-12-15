/**
 * 路由守卫（V4-T8）：按登录态与角色控制页面可达性。
 * - RequireAuth：需登录，未登录跳 /login
 * - RequireRole：需指定角色，不满足跳首页或登录页
 * 首次 /auth/me 探测未完成时显示加载态，避免刷新误跳。
 */
import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuthStore } from '../store/authStore';

function AuthLoading() {
  return <div className="route-loading"><div className="route-spinner" />正在验证登录状态…</div>;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading, resolved, refresh } = useAuthStore();
  const location = useLocation();
  // 首次挂载时触发探测（AppRouter 也会触发，幂等）
  if (!resolved && !loading) { void refresh(); return <AuthLoading />; }
  if (loading || !resolved) return <AuthLoading />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  return <>{children}</>;
}

export function RequireRole({ role, children }: { role: 'admin' | 'member'; children: ReactNode }) {
  const { user, loading, resolved, refresh } = useAuthStore();
  if (!resolved && !loading) { void refresh(); return <AuthLoading />; }
  if (loading || !resolved) return <AuthLoading />;
  if (!user) return <Navigate to="/login" replace />;
  const allowed = role === 'admin' ? user.role === 'admin' : user.role === 'member' || user.role === 'admin';
  if (!allowed) return <Navigate to="/" replace />;
  return <>{children}</>;
}
