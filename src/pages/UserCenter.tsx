/**
 * 用户中心（V4-T15）：个人资料、会员信息、卡密兑换、改密、邮箱脱敏。
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { authApi } from '../auth/api';
import SiteFooter from '../components/SiteFooter';

interface Membership {
  level: string | null;
  expiresAt: number | null;
  daysLeft: number;
}

const LEVEL_LABEL: Record<string, string> = { month: '月度会员', quarter: '季度会员', year: '年度会员' };

export default function UserCenter() {
  const navigate = useNavigate();
  const { user, refresh, logout } = useAuthStore();
  const [membership, setMembership] = useState<Membership | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [nickname, setNickname] = useState(user?.nickname ?? '');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');

  useEffect(() => {
    fetch('/api/member/me', { credentials: 'same-origin' })
      .then((r) => r.json()).then((d) => { if (d.ok) setMembership(d.membership); }).catch(() => {});
  }, [user]);

  if (!user) return <div className="route-loading">请先登录</div>;

  const redeem = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setMsg('');
    try {
      const res = await fetch('/api/member/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ code }),
      });
      const d = await res.json();
      if (!d.ok) { setError(d.error || '兑换失败'); return; }
      setMsg(`兑换成功：${LEVEL_LABEL[d.plan] || d.plan}，有效期至 ${new Date(d.newExpiresAt).toLocaleDateString('zh-CN')}`);
      setMembership(d.membership);
      setCode('');
      await refresh();
    } catch { setError('网络错误'); }
  };

  const changePw = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setMsg('');
    if (!confirmEmail.trim()) { setError('请输入完整注册邮箱'); return; }
    const res = await authApi.changePassword(oldPw, newPw, confirmEmail.trim());
    if (!res.ok) { setError(res.error || '修改失败'); return; }
    setMsg('密码已修改，请重新登录');
    setConfirmEmail(''); setOldPw(''); setNewPw('');
    setTimeout(async () => { await logout(); navigate('/login'); }, 1200);
  };

  const saveNickname = async () => {
    setError(''); setMsg('');
    const res = await fetch('/api/auth/nickname', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
      body: JSON.stringify({ nickname }),
    });
    const d = await res.json();
    if (!d.ok) { setError(d.error || '保存失败'); return; }
    setMsg('昵称已更新');
    await refresh();
  };

  return (
    <div className="legal-page">
      <div className="legal-card user-center">
        <Link to="/" className="legal-back">← 返回脑图</Link>
        <h1>用户中心</h1>

        <div className="uc-section">
          <h2>个人资料</h2>
          <div className="uc-row"><span>用户名</span><b>{user.username}</b></div>
          <div className="uc-row"><span>邮箱（脱敏）</span><b>{user.emailMasked}</b></div>
          <div className="uc-row"><span>角色</span><b>{user.role === 'admin' ? '管理员' : user.role === 'member' ? '会员' : '注册用户'}</b></div>
          <div className="uc-row">
            <span>昵称</span>
            <span className="uc-inline">
              <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} />
              <button className="mini" onClick={saveNickname}>保存</button>
            </span>
          </div>
        </div>

        <div className="uc-section">
          <h2>会员信息</h2>
          {membership?.level ? (
            <>
              <div className="uc-row"><span>当前等级</span><b className="uc-member">{LEVEL_LABEL[membership.level] || membership.level}</b></div>
              <div className="uc-row"><span>到期时间</span><b>{membership.expiresAt ? new Date(membership.expiresAt).toLocaleDateString('zh-CN') : '-'}</b></div>
              <div className="uc-row"><span>剩余天数</span><b>{membership.daysLeft} 天</b></div>
            </>
          ) : (
            <div className="uc-empty">尚未开通会员。会员享 AI 无限分析与自定义行情源。</div>
          )}
          <form className="uc-form" onSubmit={redeem}>
            <input placeholder="输入卡密（XXXX-XXXX-XXXX-XXXX）" value={code} onChange={(e) => setCode(e.target.value)} />
            <div className="uc-redeem-actions">
              <button className="primary" type="submit">兑换卡密</button>
              <Link to="/member-plans" className="uc-buy-btn">🛒 在线购买会员</Link>
            </div>
          </form>
        </div>

        <div className="uc-section">
          <h2>修改密码</h2>
          <div className="uc-hint">出于安全，修改密码需核验完整注册邮箱（页面上仅显示脱敏邮箱）。</div>
          <form className="uc-form column" onSubmit={changePw}>
            <input type="email" placeholder="完整注册邮箱" value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} />
            <input type="password" placeholder="旧密码" value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
            <input type="password" placeholder="新密码（6-72 位）" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
            <button type="submit">修改密码</button>
          </form>
        </div>

        {msg && <div className="auth-success">{msg}</div>}
        {error && <div className="auth-error">{error}</div>}
      </div>
      <SiteFooter />
    </div>
  );
}
