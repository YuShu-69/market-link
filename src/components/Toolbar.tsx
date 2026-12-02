import { useEffect, useState } from 'react';
import { useGraphStore } from '../store/graphStore';
import { useAIStore } from '../store/aiStore';
import { CATEGORY_META } from '../config/categories';
import { SCENARIOS } from '../datasource/DataSource';
import type { DataSourceMode } from '../types';

export default function Toolbar({ onApplyScenario }: { onApplyScenario: (baseline: Record<string, number>) => void }) {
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
  const setManagerOpen = useAIStore((s) => s.setManagerOpen);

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
            <option value="random">随机游走</option>
            {Object.keys(SCENARIOS).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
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
            <div className="dropdown-row">
              <input placeholder="场景名" value={saveName} onChange={(e) => setSaveName(e.target.value)} />
              <button onClick={() => { if (saveName.trim()) { saveScenario(saveName.trim()); setSaveName(''); } }}>保存</button>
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
      </div>
    </header>
  );
}
