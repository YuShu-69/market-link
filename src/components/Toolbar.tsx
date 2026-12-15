import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useGraphStore } from '../store/graphStore';
import { useAIStore } from '../store/aiStore';
import { useAuthStore } from '../store/authStore';
import { useFeatureStore } from '../store/featureStore';
import NotificationBell from './NotificationBell';
import { guestConsumeScenario } from '../utils/guestLimit';
import { CATEGORY_META } from '../config/categories';
import { SCENARIOS } from '../datasource/DataSource';
import type { DataSourceMode, SourceHealthInfo, WeightMode } from '../types';

export interface QuoteStatusView {
  status: string;
  sources: SourceHealthInfo[];
  lastUpdate: number | null;
}

export default function Toolbar({
  onApplyScenario,
  quoteStatus,
  onOpenAdminConfig,
}: {
  onApplyScenario: (baseline: Record<string, number>) => void;
  quoteStatus?: QuoteStatusView;
  onOpenAdminConfig?: () => void;
}) {
  const viewMode = useGraphStore((s) => s.viewMode);
  const setViewMode = useGraphStore((s) => s.setViewMode);
  const mode = useGraphStore((s) => s.mode);
  const setMode = useGraphStore((s) => s.setMode);
  const datasourceMode = useGraphStore((s) => s.datasourceMode);
  const setDatasourceMode = useGraphStore((s) => s.setDatasourceMode);
  const past = useGraphStore((s) => s.past);
  const future = useGraphStore((s) => s.future);
  const undo = useGraphStore((s) => s.undo);
  const redo = useGraphStore((s) => s.redo);
  const reset = useGraphStore((s) => s.reset);
  const categoryFilter = useGraphStore((s) => s.categoryFilter);
  const setCategoryFilter = useGraphStore((s) => s.setCategoryFilter);
  const searchQuery = useGraphStore((s) => s.searchQuery);
  const submitSearch = useGraphStore((s) => s.submitSearch);
  const scenarios = useGraphStore((s) => s.scenarios);
  const saveScenario = useGraphStore((s) => s.saveScenario);
  const loadScenario = useGraphStore((s) => s.loadScenario);
  const deleteScenario = useGraphStore((s) => s.deleteScenario);
  const scenarioName = useGraphStore((s) => s.scenarioName);
  const cfg = useGraphStore((s) => s.cfg);
  const setCfg = useGraphStore((s) => s.setCfg);
  // V3 权重模式
  const weightMode = useGraphStore((s) => s.weightMode);
  const setWeightMode = useGraphStore((s) => s.setWeightMode);
  const alpha = useGraphStore((s) => s.alpha);
  const setAlpha = useGraphStore((s) => s.setAlpha);
  const setManagerOpen = useAIStore((s) => s.setManagerOpen);
  // V4-T18：功能开关（关闭的模式按钮隐藏）
  const featOn = useFeatureStore((s) => s.isOn);
  // V4：登录态（后台入口仅 admin 可见；游客引导登录）
  const authUser = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [guestTip, setGuestTip] = useState('');

  const [saveName, setSaveName] = useState('');
  const [showScenarios, setShowScenarios] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  // 搜索框本地输入，回车/点击按钮才提交（避免实时输入干扰 3D 聚焦）
  const [searchInput, setSearchInput] = useState(searchQuery);
  useEffect(() => { setSearchInput(searchQuery); }, [searchQuery]);

  const doSearch = () => submitSearch(searchInput.trim());
  const clearSearch = () => { setSearchInput(''); submitSearch(''); };

  return (
    <header className="toolbar">
      <div className="toolbar-brand">
        <span className="brand-mark">◎</span>
        <div>
          <div className="brand-name">MarketLink 汇脉</div>
          <div className="brand-sub">市场关联脑图 · 认知沙盘</div>
        </div>
      </div>

      <div className="toolbar-search">
        <div className="search-box">
          <input
            placeholder="搜索板块，回车定位…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }}
          />
          {searchInput && (
            <button className="search-clear" title="清除搜索" onClick={clearSearch}>✕</button>
          )}
          <button className="search-go" title="搜索并定位" onClick={doSearch}>🔍 搜索</button>
        </div>
        <select value={categoryFilter ?? ''} onChange={(e) => setCategoryFilter(e.target.value || null)}>
          <option value="">全部类别</option>
          {CATEGORY_META.map((c) => <option key={c.key} value={c.key}>{c.icon} {c.label}</option>)}
        </select>
      </div>

      <div className="toolbar-group">
        <div className="seg view-seg">
          <button className={viewMode === '2d' ? 'active' : ''} onClick={() => setViewMode('2d')}>◈ 2D 平面</button>
          <button className={viewMode === '3d' ? 'active' : ''} onClick={() => setViewMode('3d')}>✦ 3D 星系</button>
        </div>
      </div>

      <div className="toolbar-group">
        <div className="seg">
          <button className={mode === 'sandbox' ? 'active' : ''} onClick={() => setMode('sandbox')}>沙盘推演</button>
          <button className={mode === 'simulation' ? 'active' : ''} onClick={() => setMode('simulation')}>模拟行情</button>
        </div>
      </div>

      <div className="toolbar-group weight-group">
        <div className="seg">
          <button className={weightMode === 'rule' ? 'active' : ''} onClick={() => setWeightMode('rule')} title="仅用专家规则权重（V2 行为）">规则</button>
          {featOn('data_driven') && (
            <button className={weightMode === 'data' ? 'active' : ''} onClick={() => setWeightMode('data')} title="仅用历史相关性权重">数据</button>
          )}
          {featOn('mixed_mode') && (
            <button className={weightMode === 'mixed' ? 'active' : ''} onClick={() => setWeightMode('mixed')} title="规则与数据加权融合">混合</button>
          )}
        </div>
        {weightMode === 'mixed' && (
          <span className="alpha-ctrl" title="专家规则占比 α，其余为历史数据">
            α <input type="range" min={0} max={1} step={0.05} value={alpha} onChange={(e) => setAlpha(+e.target.value)} />
            <b>{alpha.toFixed(2)}</b>
          </span>
        )}
      </div>

      {mode === 'simulation' && (
        <div className="toolbar-group">
          <select
            value={datasourceMode}
            onChange={(e) => {
              const m = e.target.value as DataSourceMode;
              setDatasourceMode(m);
              if (m === 'random') onApplyScenario({});
            }}
          >
            <option value="realtime">● 实时行情(V3)</option>
            <option value="random">随机游走</option>
            {Object.keys(SCENARIOS).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          {datasourceMode === 'realtime' && quoteStatus && (
            <span
              className={`quote-status ${quoteStatus.status}`}
              title={quoteStatus.sources.map((s) => `${s.id}: ${s.status}`).join(' · ')}
            >
              {quoteStatus.status === 'connected' ? '🟢 已连接' :
               quoteStatus.status === 'connecting' ? '🟡 连接中' :
               quoteStatus.status === 'degraded' ? '🟠 部分重连' : '🔴 断连'}
            </span>
          )}
        </div>
      )}

      <div className="toolbar-group">
        <button title="撤销" disabled={past.length === 0} onClick={undo}>↶ 撤销</button>
        <button title="重做" disabled={future.length === 0} onClick={redo}>↷ 重做</button>
        <button onClick={reset}>⟲ 重置</button>
      </div>

      <div className="toolbar-group scenario-group">
        <button onClick={() => setShowScenarios((v) => !v)}>▣ 场景{scenarioName ? ` · ${scenarioName}` : ''}</button>
        {showScenarios && (
          <div className="dropdown">
            {guestTip && <div className="guest-limit-tip">⚠ {guestTip} · <a href="/register">立即注册 →</a></div>}
            <div className="dropdown-row">
              <input placeholder="场景名" value={saveName} onChange={(e) => setSaveName(e.target.value)} />
              <button onClick={() => {
                if (!saveName.trim()) return;
                // V4-T6：游客每天限存 1 次场景
                if (!authUser && !guestConsumeScenario()) {
                  setGuestTip('游客每天仅可保存 1 个场景，注册后不限');
                  return;
                }
                saveScenario(saveName.trim()); setSaveName(''); setGuestTip('');
              }}>保存</button>
            </div>
            <div className="dropdown-list">
              {scenarios.length === 0 && <div className="muted pad">暂无已保存场景</div>}
              {scenarios.map((s) => (
                <div key={s.name} className="dropdown-item">
                  <span onClick={() => loadScenario(s.name)} className="scenario-load">{s.name}</span>
                  <button className="mini danger" onClick={() => deleteScenario(s.name)}>✕</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="toolbar-group">
        <button onClick={() => setShowConfig((v) => !v)} title="传导参数">⚙ 参数</button>
        {showConfig && (
          <div className="dropdown config-dropdown">
            <label>衰减系数 α <b>{cfg.decay.toFixed(2)}</b></label>
            <input type="range" min={0.1} max={1} step={0.05} value={cfg.decay} onChange={(e) => setCfg({ decay: +e.target.value })} />
            <label>传导深度 <b>{cfg.maxDepth}</b></label>
            <input type="range" min={1} max={6} step={1} value={cfg.maxDepth} onChange={(e) => setCfg({ maxDepth: +e.target.value })} />
            <label>迭代上限 <b>{cfg.maxIterations}</b></label>
            <input type="range" min={2} max={20} step={1} value={cfg.maxIterations} onChange={(e) => setCfg({ maxIterations: +e.target.value })} />
          </div>
        )}
      </div>

      <div className="toolbar-group">
        <button onClick={() => setManagerOpen(true)} title="查看/回撤 AI 变更与分析日志">✦ AI 数据</button>
        {authUser?.role === 'admin' && (
          <button onClick={() => onOpenAdminConfig?.()} title="系统/用户参数配置（含帮助说明）">⚙ 后台配置</button>
        )}
      </div>

      <NotificationBell />

      <div className="toolbar-group user-group">
        {authUser ? (
          <>
            <button className="user-chip" onClick={() => setShowUserMenu((v) => !v)} title="账号菜单">
              👤 {authUser.nickname || authUser.username}
            </button>
            {showUserMenu && (
              <div className="dropdown user-dropdown">
                <div className="user-info">
                  <b>{authUser.nickname || authUser.username}</b>
                  <span>{authUser.emailMasked} · {authUser.role === 'admin' ? '管理员' : authUser.role === 'member' ? '会员' : '注册用户'}</span>
                </div>
                <Link to="/me" onClick={() => setShowUserMenu(false)}>用户中心</Link>
                {authUser.role === 'admin' && <Link to="/admin" onClick={() => setShowUserMenu(false)}>管理后台</Link>}
                <button onClick={async () => { await logout(); setShowUserMenu(false); navigate('/'); }}>登出</button>
              </div>
            )}
          </>
        ) : (
          <>
            <Link to="/login" className="auth-link">登录</Link>
            <Link to="/register" className="auth-link primary">注册</Link>
          </>
        )}
      </div>
    </header>
  );
}
