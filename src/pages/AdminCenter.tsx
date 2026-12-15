/**
 * 管理后台（V4-T16~T21）：单页多 Tab——用户/卡密/会员/功能/公告/看板/日志。
 * 所有接口已在后端 requireRole('admin')，前端按角色守卫（AppRouter /admin/*）。
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SiteFooter from '../components/SiteFooter';

type Tab = 'dashboard' | 'users' | 'cards' | 'features' | 'announcements' | 'logs';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'dashboard', label: '📊 数据看板' },
  { key: 'users', label: '👥 用户管理' },
  { key: 'cards', label: '🎟 卡密管理' },
  { key: 'features', label: '⚙ 功能开关' },
  { key: 'announcements', label: '📢 公告管理' },
  { key: 'logs', label: '📜 日志' },
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { credentials: 'same-origin', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  return res.json() as Promise<T>;
}

export default function AdminCenter() {
  const [tab, setTab] = useState<Tab>('dashboard');
  return (
    <div className="admin-page">
      <header className="admin-head">
        <div><h1>管理后台</h1><span className="admin-sub">MarketLink 汇脉 · 运营控制台</span></div>
        <Link to="/" className="legal-back">← 返回脑图</Link>
      </header>
      <nav className="admin-tabs">
        {TABS.map((t) => <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </nav>
      <div className="admin-content">
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'users' && <Users />}
        {tab === 'cards' && <Cards />}
        {tab === 'features' && <Features />}
        {tab === 'announcements' && <Announcements />}
        {tab === 'logs' && <Logs />}
      </div>
      <SiteFooter />
    </div>
  );
}

/** 数据看板 */
function Dashboard() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  useEffect(() => { api<Record<string, unknown>>('/admin/dashboard').then(setData).catch(() => {}); }, []);
  if (!data) return <div className="admin-loading">加载中…</div>;
  const ov = data.overview as Record<string, number> | undefined;
  return (
    <div>
      <h2 className="admin-section-title">核心指标（累计）</h2>
      <div className="stat-grid">
        {ov && Object.entries(ov).map(([k, v]) => (
          <div className="stat-card" key={k}>
            <div className="stat-value">{v}</div>
            <div className="stat-label">{{ users: '用户总数', members: '会员总数', aiCalls: 'AI 分析次数', pv: '页面浏览 PV', uv: '访客 UV' }[k] || k}</div>
          </div>
        ))}
      </div>
      <h2 className="admin-section-title">近 7 天趋势（AI / PV）</h2>
      <div className="trend-list">
        {(data.trend as Array<{ date: string; ai: number; pv: number }>)?.map((t) => (
          <div className="trend-row" key={t.date}>
            <span>{t.date}</span>
            <span className="bar"><i style={{ width: `${Math.min(100, t.ai * 10)}%`, background: '#6d5efc' }} /></span>
            <b>AI {t.ai}</b>
            <span className="bar"><i style={{ width: `${Math.min(100, t.pv * 5)}%`, background: '#2dd4bf' }} /></span>
            <b>PV {t.pv}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 用户管理 */
function Users() {
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => api<{ users: Array<Record<string, unknown>> }>(`/admin/users?q=${encodeURIComponent(q)}`).then((d) => setUsers(d.users)).catch(() => {});
  useEffect(() => { load(); }, [q]);

  const act = async (id: number, action: string, body?: unknown) => {
    const res = await api<{ ok: boolean; error?: string }>(`/admin/users/${id}/${action}`, {
      method: 'POST', body: JSON.stringify(body ?? {}),
    });
    setMsg(res.ok ? '操作成功' : (res.error || '操作失败'));
    load();
  };

  return (
    <div>
      <div className="admin-toolbar">
        <input placeholder="搜索用户名/邮箱" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {msg && <div className="admin-msg">{msg}</div>}
      <div className="admin-table">
        <div className="tr th"><span>ID</span><span>用户名</span><span>邮箱</span><span>角色</span><span>状态</span><span>操作</span></div>
        {users.map((u) => (
          <div className="tr" key={String(u.id)}>
            <span>{String(u.id)}</span><span>{String(u.username)}</span><span>{String(u.emailMasked)}</span>
            <span>{String(u.role)}</span><span>{String(u.status)}</span>
            <span className="row-actions">
              <button className="mini" onClick={() => act(Number(u.id), 'ban', { banned: u.status !== 'banned' })}>{u.status === 'banned' ? '解封' : '封禁'}</button>
              <button className="mini" onClick={() => { const p = prompt('新密码（6-72 位）'); if (p) act(Number(u.id), 'password', { password: p }); }}>改密</button>
              <select className="mini" value={String(u.role)} onChange={(e) => {
                const role = e.target.value;
                if (role === 'member') {
                  const days = prompt('设置会员天数（1-3650，默认30）。将叠加到现有会员时长：', '30');
                  if (days === null) return; // 取消
                  act(Number(u.id), 'role', { role, days: Number(days) || 30 });
                } else {
                  act(Number(u.id), 'role', { role });
                }
              }}>
                <option value="user">user</option><option value="member">member</option><option value="admin">admin</option>
              </select>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 卡密管理 */
function Cards() {
  const [stats, setStats] = useState<Record<string, number>>({});
  const [type, setType] = useState('month');
  const [count, setCount] = useState(10);
  const [generated, setGenerated] = useState<string[]>([]);
  const [cards, setCards] = useState<Array<Record<string, unknown>>>([]);
  const [msg, setMsg] = useState('');
  const load = () => api<{ stats: Record<string, number>; cards: Array<Record<string, unknown>> }>('/admin/cards')
    .then((d) => { setStats(d.stats); setCards(d.cards ?? []); }).catch(() => {});
  useEffect(() => { load(); }, []);

  const voidCard = async (id: number) => {
    const d = await api<{ ok: boolean; error?: string }>(`/admin/cards/${id}/void`, { method: 'POST' });
    setMsg(d.ok ? '卡密已作废' : (d.error || '作废失败'));
    load();
  };

  const generate = async () => {
    const d = await api<{ ok: boolean; codes?: string[]; error?: string }>('/admin/cards/generate', {
      method: 'POST', body: JSON.stringify({ type, count }),
    });
    if (d.ok && d.codes) { setGenerated(d.codes); setMsg(`已生成 ${d.codes.length} 张卡密`); load(); }
    else setMsg(d.error || '生成失败');
  };

  return (
    <div>
      <div className="stat-grid small">
        <div className="stat-card"><div className="stat-value">{stats.total ?? 0}</div><div className="stat-label">总卡密</div></div>
        <div className="stat-card"><div className="stat-value">{stats.unused ?? 0}</div><div className="stat-label">未使用</div></div>
        <div className="stat-card"><div className="stat-value">{stats.used ?? 0}</div><div className="stat-label">已使用</div></div>
        <div className="stat-card"><div className="stat-value">{stats.voided ?? 0}</div><div className="stat-label">已作废</div></div>
      </div>
      <h2 className="admin-section-title">批量生成</h2>
      <div className="admin-toolbar">
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="month">月度（30天）</option><option value="quarter">季度（90天）</option><option value="year">年度（365天）</option>
        </select>
        <input type="number" min={1} max={500} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        <button onClick={generate}>生成</button>
      </div>
      {msg && <div className="admin-msg">{msg}</div>}
      {generated.length > 0 && (
        <div className="card-codes">
          {generated.map((code) => <code key={code}>{code}</code>)}
        </div>
      )}
      <h2 className="admin-section-title">卡密列表（未使用可作废）</h2>
      <div className="admin-table card-table">
        <div className="tr th card-tr"><span>ID</span><span>卡密</span><span>档位</span><span>状态</span><span>操作</span></div>
        {cards.length === 0 && <div className="muted pad">暂无卡密</div>}
        {cards.map((cd) => (
          <div className="tr card-tr" key={String(cd.id)}>
            <span>{String(cd.id)}</span>
            <span><code>{String(cd.code)}</code></span>
            <span>{String(cd.type)}</span>
            <span>{String(cd.status)}</span>
            <span className="row-actions">
              {String(cd.status) === 'unused'
                ? <button className="mini danger" onClick={() => voidCard(Number(cd.id))}>作废</button>
                : <span className="muted">—</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 功能开关 + API Key */
function Features() {
  const [features, setFeatures] = useState<Array<Record<string, unknown>>>([]);
  const [secrets, setSecrets] = useState<Record<string, boolean>>({});
  const [secretName, setSecretName] = useState('llm');
  const [secretValue, setSecretValue] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => {
    api<{ features: Array<Record<string, unknown>> }>('/admin/features').then((d) => setFeatures(d.features)).catch(() => {});
    api<{ configured: Record<string, boolean> }>('/admin/secrets').then((d) => setSecrets(d.configured)).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const toggle = async (key: string, enabled: boolean) => {
    await api(`/admin/features/${key}`, { method: 'PUT', body: JSON.stringify({ enabled: !enabled }) });
    load();
  };
  const saveSecret = async () => {
    const d = await api<{ ok: boolean; error?: string }>(`/admin/secret/${secretName}`, { method: 'PUT', body: JSON.stringify({ value: secretValue }) });
    setMsg(d.ok ? '密钥已加密保存（不会明文回传）' : (d.error || '保存失败'));
    setSecretValue(''); load();
  };

  return (
    <div>
      <h2 className="admin-section-title">功能总开关</h2>
      <div className="feature-list">
        {features.map((f) => (
          <div className="feature-row" key={String(f.key)}>
            <span><b>{String(f.key)}</b><small>{String(f.description)}</small></span>
            <button className={`toggle ${f.enabled ? 'on' : ''}`} onClick={() => toggle(String(f.key), !!f.enabled)}>{f.enabled ? '开启' : '关闭'}</button>
          </div>
        ))}
      </div>
      <h2 className="admin-section-title">系统 API Key（AES 加密存储）</h2>
      <div className="admin-toolbar">
        <select value={secretName} onChange={(e) => setSecretName(e.target.value)}>
          <option value="llm">DeepSeek（{secrets.llm ? '已配置' : '未配置'}）</option>
          <option value="ocr">OCR（{secrets.ocr ? '已配置' : '未配置'}）</option>
        </select>
        <input type="password" placeholder="粘贴新 Key（不明文回传）" value={secretValue} onChange={(e) => setSecretValue(e.target.value)} />
        <button onClick={saveSecret}>保存</button>
      </div>
      {msg && <div className="admin-msg">{msg}</div>}
    </div>
  );
}

/** 公告管理 */
function Announcements() {
  const [list, setList] = useState<Array<Record<string, unknown>>>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('important');
  const [msg, setMsg] = useState('');
  const load = () => api<{ announcements: Array<Record<string, unknown>> }>('/admin/announcements').then((d) => setList(d.announcements)).catch(() => {});
  useEffect(() => { load(); }, []);

  const publish = async () => {
    const d = await api<{ ok: boolean; error?: string }>('/admin/announcements', {
      method: 'POST', body: JSON.stringify({ title, content, category, status: 'published' }),
    });
    if (d.ok) { setMsg(category === 'info' ? '站内通知已发布，用户通知中心可见' : '重要公告已发布，首页横幅轮播可见'); setTitle(''); setContent(''); load(); }
    else setMsg(d.error || '发布失败');
  };
  const remove = async (id: number) => { await api(`/admin/announcements/${id}`, { method: 'DELETE' }); load(); };
  const toggleStatus = async (a: Record<string, unknown>) => {
    const next = a.status === 'published' ? 'draft' : 'published';
    await api(`/admin/announcements/${a.id}`, { method: 'POST', body: JSON.stringify({ status: next }) });
    load();
  };

  return (
    <div>
      <h2 className="admin-section-title">发布公告</h2>
      <div className="admin-toolbar column">
        <div className="announce-category-row">
          <label className={category === 'important' ? 'active' : ''}>
            <input type="radio" name="announce-cat" checked={category === 'important'} onChange={() => setCategory('important')} />
            📢 重要公告（首页横幅轮播）
          </label>
          <label className={category === 'info' ? 'active' : ''}>
            <input type="radio" name="announce-cat" checked={category === 'info'} onChange={() => setCategory('info')} />
            🔔 站内信息（通知中心，红点提示）
          </label>
        </div>
        <input placeholder="公告标题" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea placeholder="公告内容" value={content} onChange={(e) => setContent(e.target.value)} rows={4} />
        <button onClick={publish}>发布{category === 'info' ? '站内通知' : '重要公告'}</button>
      </div>
      {msg && <div className="admin-msg">{msg}</div>}
      <div className="announce-list">
        {list.map((a) => {
          const cat = String(a.category ?? 'important');
          return (
            <div className="announce-item" key={String(a.id)}>
              <div>
                <b>{String(a.title)}</b>
                <span className={`cat-tag ${cat}`}>{cat === 'info' ? '站内信息' : '重要公告'}</span>
                <span className="status-tag">{String(a.status)}</span>
              </div>
              <p>{String(a.content).slice(0, 120)}</p>
              <div className="announce-item-actions">
                <button className="mini" onClick={() => toggleStatus(a)}>{a.status === 'published' ? '撤回' : '发布'}</button>
                <button className="mini danger" onClick={() => remove(Number(a.id))}>删除</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 日志 */
function Logs() {
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [type, setType] = useState('');
  useEffect(() => { api<{ logs: Array<Record<string, unknown>> }>(`/admin/logs?type=${type}`).then((d) => setLogs(d.logs)).catch(() => {}); }, [type]);
  return (
    <div>
      <div className="admin-toolbar">
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">全部类型</option><option value="login">登录</option><option value="operation">操作</option><option value="ai">AI 调用</option>
        </select>
      </div>
      <div className="log-list">
        {logs.map((l) => (
          <div className="log-row" key={String(l.id)}>
            <span>{new Date(Number(l.created_at)).toLocaleString('zh-CN')}</span>
            <span className="log-type">{String(l.type)}</span>
            <b>{String(l.action)}</b>
            <span>{String(l.detail)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
