/**
 * 应用路由（V4-T8）：
 * - 公开：/（脑图，游客可看）、/login /register /forgot、/legal/*
 * - 受保护：/admin/*（仅 admin，V4.2 后台）、/me（需登录，V4.2 用户中心）
 * 首次挂载拉取 /auth/me 建立登录态；失败不影响游客浏览脑图。
 */
import { useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import App from './App';
import { LoginPage, RegisterPage, ForgotPasswordPage } from './pages/AuthPages';
import { TermsPage, PrivacyPage } from './pages/legal/LegalPages';
import UserCenter from './pages/UserCenter';
import AdminCenter from './pages/AdminCenter';
import MemberPlans from './pages/MemberPlans';
import { RequireAuth, RequireRole } from './components/RouteGuard';
import { useAuthStore } from './store/authStore';
import { useGraphStore } from './store/graphStore';

/** 占位页（V4.2 实现具体页面） */
function Placeholder({ name }: { name: string }) {
  return (
    <div className="route-placeholder">
      <h2>{name}</h2>
      <p>该模块将在 V4.2 阶段开放。</p>
      <a href="/">← 返回脑图</a>
    </div>
  );
}

export default function AppRouter() {
  const refresh = useAuthStore((s) => s.refresh);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const setScenarioOwner = useGraphStore((s) => s.setScenarioOwner);

  useEffect(() => { void refresh(); }, [refresh]);
  // V4-T5：登录态变化时切换场景归属分区，A 用户看不到 B 用户场景
  useEffect(() => { setScenarioOwner(userId); }, [userId, setScenarioOwner]);

  return (
    <Routes>
      {/* 公开页面 */}
      <Route path="/" element={<App />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot" element={<ForgotPasswordPage />} />
      <Route path="/legal/terms" element={<TermsPage />} />
      <Route path="/legal/privacy" element={<PrivacyPage />} />
      <Route path="/member-plans" element={<MemberPlans />} />

      {/* 受保护页面（V4.2 具体化） */}
      <Route path="/me" element={<RequireAuth><UserCenter /></RequireAuth>} />
      <Route path="/admin/*" element={<RequireRole role="admin"><AdminCenter /></RequireRole>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
