/**
 * 认证页面（V4-T8）：登录 / 注册 / 找回密码。
 * 共享 AuthLayout 视觉（渐变背景 + 品牌 + 卡片），风格与产品暗色系一致。
 */
import { useState, type ReactNode, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi } from '../auth/api';
import { useAuthStore } from '../store/authStore';
import SiteFooter from '../components/SiteFooter';

function AuthLayout({ title, subtitle, children, footer }: {
  title: string; subtitle: string; children: ReactNode; footer: ReactNode;
}) {
  return (
    <div className="auth-page">
      <div className="auth-bg-orbit auth-bg-orbit-1" />
      <div className="auth-bg-orbit auth-bg-orbit-2" />
      <div className="auth-card">
        <Link to="/" className="auth-brand">
          <span className="brand-mark">◎</span>
          <span className="auth-brand-name">MarketLink 汇脉</span>
        </Link>
        <div className="auth-tagline">市场关联脑图 · 认知沙盘</div>
        <h1 className="auth-title">{title}</h1>
        <p className="auth-subtitle">{subtitle}</p>
        {children}
        <div className="auth-footer">{footer}</div>
      </div>
      <div className="auth-legal">
        <Link to="/legal/terms">用户协议</Link> · <Link to="/legal/privacy">隐私政策</Link>
      </div>
      <SiteFooter />
    </div>
  );
}

function Field({ label, type = 'text', value, onChange, placeholder, autoComplete }: {
  label: string; type?: string; value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string;
}) {
  return (
    <label className="auth-field">
      <span>{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} required />
    </label>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const setUser = useAuthStore((s) => s.setUser);
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const res = await authApi.login(account.trim(), password);
      if (!res.ok || !res.user) { setError(res.error || '登录失败'); return; }
      setUser(res.user);
      navigate('/', { replace: true });
    } catch { setError('网络错误，请稍后重试'); } finally { setBusy(false); }
  };

  return (
    <AuthLayout title="欢迎回来" subtitle="登录后继续你的市场推演" footer={<>还没有账号？<Link to="/register">立即注册</Link></>}>
      <form className="auth-form" onSubmit={submit}>
        <Field label="用户名或邮箱" value={account} onChange={setAccount} placeholder="请输入账号" autoComplete="username" />
        <Field label="密码" type="password" value={password} onChange={setPassword} placeholder="请输入密码" autoComplete="current-password" />
        {error && <div className="auth-error">{error}</div>}
        <button className="auth-submit" type="submit" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
        <Link to="/forgot" className="auth-forgot-link">忘记密码？</Link>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const setUser = useAuthStore((s) => s.setUser);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const res = await authApi.register(username.trim(), email.trim(), password);
      if (!res.ok || !res.user) { setError(res.error || '注册失败'); return; }
      setUser(res.user);
      navigate('/', { replace: true });
    } catch { setError('网络错误，请稍后重试'); } finally { setBusy(false); }
  };

  return (
    <AuthLayout title="创建账号" subtitle="加入汇脉，开启市场联动推演" footer={<>已有账号？<Link to="/login">去登录</Link></>}>
      <form className="auth-form" onSubmit={submit}>
        <Field label="用户名" value={username} onChange={setUsername} placeholder="3-20 位字母/数字/下划线" autoComplete="username" />
        <Field label="邮箱" type="email" value={email} onChange={setEmail} placeholder="用于找回密码" autoComplete="email" />
        <Field label="密码" type="password" value={password} onChange={setPassword} placeholder="6-72 位" autoComplete="new-password" />
        {error && <div className="auth-error">{error}</div>}
        <button className="auth-submit" type="submit" disabled={busy}>{busy ? '注册中…' : '注册并登录'}</button>
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [originalPassword, setOriginalPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const res = await authApi.forgotPassword(email.trim(), originalPassword, newPassword);
      if (!res.ok) { setError(res.error || '重置失败'); return; }
      setDone(true);
    } catch { setError('网络错误，请稍后重试'); } finally { setBusy(false); }
  };

  return (
    <AuthLayout title="找回密码" subtitle="核实注册邮箱与原始密码即可重置" footer={<Link to="/login">返回登录</Link>}>
      {done ? (
        <div className="auth-success">
          <div>密码已重置，请用新密码登录。</div>
          <button className="auth-submit" onClick={() => navigate('/login')}>去登录</button>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <Field label="注册邮箱" type="email" value={email} onChange={setEmail} placeholder="注册时填写的邮箱" autoComplete="email" />
          <Field label="原始密码" type="password" value={originalPassword} onChange={setOriginalPassword} placeholder="当前正在使用的密码" autoComplete="current-password" />
          <Field label="新密码" type="password" value={newPassword} onChange={setNewPassword} placeholder="6-72 位新密码" autoComplete="new-password" />
          <div className="auth-hint">验证失败 5 次将转由管理员处理。</div>
          {error && <div className="auth-error">{error}</div>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? '重置中…' : '重置密码'}</button>
        </form>
      )}
    </AuthLayout>
  );
}
