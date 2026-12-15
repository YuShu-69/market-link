import { useCallback, useEffect, useRef, useState } from 'react';
import GraphCanvas from './components/GraphCanvas';
import GraphCanvas3D from './components/GraphCanvas3D';
import NodePanel from './components/NodePanel';
import Toolbar from './components/Toolbar';
import Legend from './components/Legend';
import AIInputPanel from './components/AIInputPanel';
import AIResultPanel from './components/AIResultPanel';
import AIDataManager from './components/AIDataManager';
import KeyboardHelp from './components/KeyboardHelp';
import WebGLNotice from './components/WebGLNotice';
import AdminConfigPanel from './components/AdminConfigPanel';
import AnnouncementBanner from './components/AnnouncementBanner';
import SiteFooter from './components/SiteFooter';
import { useKeyboardNav } from './hooks/useKeyboardNav';
import { useGraphStore } from './store/graphStore';
import { useAIStore } from './store/aiStore';
import { useFeatureStore } from './store/featureStore';
import { applyAnalysis } from './engine/applyAnalysis';
import { MockDataSource } from './datasource/MockDataSource';
import { RealDataSource } from './datasource/RealDataSource';
import { registerDataSource } from './datasource/DataSource';
import { SCENARIOS } from './datasource/DataSource';
import { getWeights } from './ai/client';
import { loadRuntimeConfig, resolveValue } from './config/runtimeConfig';
import type { SourceHealthInfo } from './types';

export default function App() {
  const viewMode = useGraphStore((s) => s.viewMode);
  const aiResultOpen = useAIStore((s) => s.resultOpen);
  const mode = useGraphStore((s) => s.mode);
  const datasourceMode = useGraphStore((s) => s.datasourceMode);
  const graph = useGraphStore((s) => s.graph);
  const applyQuotes = useGraphStore((s) => s.applyQuotes);
  const applyScenarioBaseline = useGraphStore((s) => s.applyScenarioBaseline);
  const dsRef = useRef<MockDataSource | null>(null);
  const realDsRef = useRef<RealDataSource | null>(null);
  const [kbdHelpOpen, setKbdHelpOpen] = useState(false);
  const [webglNoticeOpen, setWebglNoticeOpen] = useState(false);
  // V3 实时行情连接状态
  const [quoteStatus, setQuoteStatus] = useState<{
    status: string;
    sources: SourceHealthInfo[];
    lastUpdate: number | null;
  }>({ status: 'idle', sources: [], lastUpdate: null });
  const [adminConfigOpen, setAdminConfigOpen] = useState(false);
  const toggleKbdHelp = useCallback(() => setKbdHelpOpen((v) => !v), []);
  const showWebglNotice = useCallback(() => setWebglNoticeOpen(true), []);
  useKeyboardNav({ helpOpen: kbdHelpOpen, toggleHelp: toggleKbdHelp });

  // V4-T20：访问埋点（每会话一次，避免刷新重复计数）
  useEffect(() => {
    try {
      if (!sessionStorage.getItem('market-link:visited')) {
        sessionStorage.setItem('market-link:visited', '1');
        fetch('/api/visit', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      }
    } catch { /* 存储不可用时静默 */ }
  }, []);

  // 注册模拟数据源（可拔插演示）
  useEffect(() => {
    const ids = Object.keys(useGraphStore.getState().graph.nodes);
    const ds = new MockDataSource(ids, 5000);
    registerDataSource(ds);
    dsRef.current = ds;
    // 初始注入一帧模拟行情，避免全图灰暗、便于直观看到配色与联动
    ds.getQuotes().then((quotes) => useGraphStore.getState().applyQuotes(quotes));
    // V4-T18：加载功能开关，关闭 data_driven 时重置权重模式为规则
    useFeatureStore.getState().load().then(() => {
      const f = useFeatureStore.getState().flags;
      const wm = useGraphStore.getState().weightMode;
      if ((wm === 'data' && f.data_driven === false) || (wm === 'mixed' && f.mixed_mode === false)) {
        useGraphStore.getState().setWeightMode('rule');
      }
    }).catch(() => {});
    // V3-T10：加载后端配置（含帮助元数据），应用用户级默认值（α/刷新频率）
    loadRuntimeConfig().then(() => {
      const alphaDefault = resolveValue('alpha');
      if (Number.isFinite(alphaDefault)) useGraphStore.getState().setAlpha(alphaDefault);
    }).catch(() => { /* 配置不可用时用内置默认 */ });
    // V3：拉取历史相关性矩阵，注入数据权重（失败静默——后端无历史数据时保持 V2 行为）
    getWeights(60).then((res) => {
      if (res.pairs?.length) {
        useGraphStore.getState().injectDataWeights(res.pairs);
      }
    }).catch(() => { /* 数据权重未就绪，保持规则模式行为 */ });
    return () => { dsRef.current = null; };
  }, []);

  // 模拟行情模式：订阅数据源推送，直接覆盖涨跌幅（不入撤销栈）
  // V3：datasourceMode==='realtime' 时切换为后端聚合的真实行情源
  useEffect(() => {
    if (mode !== 'simulation') return;

    if (datasourceMode === 'realtime') {
      const real = new RealDataSource(30_000);
      realDsRef.current = real;
      setQuoteStatus((s) => ({ ...s, status: 'connecting' }));
      real.getHealth().then((h) => {
        setQuoteStatus({ status: h.status, sources: h.sources, lastUpdate: null });
      }).catch(() => setQuoteStatus((s) => ({ ...s, status: 'disconnected' })));
      const unsub = real.subscribe((quotes) => {
        applyQuotes(quotes);
        setQuoteStatus((s) => ({
          status: real.getStatus(),
          sources: s.sources,
          lastUpdate: real.getLastTimestamp(),
        }));
      });
      return () => { unsub(); realDsRef.current = null; };
    }

    if (!dsRef.current) return;
    const ds = dsRef.current;
    if (Object.keys(SCENARIOS).includes(datasourceMode)) {
      ds.setScenario(datasourceMode);
      applyScenarioBaseline(SCENARIOS[datasourceMode]);
    } else {
      ds.setMode('random');
    }
    return ds.subscribe((quotes) => applyQuotes(quotes));
  }, [mode, datasourceMode, applyQuotes, applyScenarioBaseline]);

  // 节点规模变化时同步给数据源
  useEffect(() => {
    if (dsRef.current) dsRef.current = new MockDataSource(Object.keys(graph.nodes), 5000);
  }, [Object.keys(graph.nodes).length]);

  const handleApplyScenario = (baseline: Record<string, number>) => {
    applyScenarioBaseline(baseline);
  };

  const handleApplyAI = async (payload: Parameters<typeof applyAnalysis>[0]) => {
    await applyAnalysis(payload);
    // 应用后收起结果面板，让用户看到联动后的脑图
    useAIStore.getState().closeResult();
  };

  return (
    <div className="app">
      <Toolbar onApplyScenario={handleApplyScenario} quoteStatus={quoteStatus} onOpenAdminConfig={() => setAdminConfigOpen(true)} />
      <AnnouncementBanner />
      <div className="workspace">
        <main className="canvas-wrap">
          {viewMode === '3d' ? <GraphCanvas3D onWebGLUnavailable={showWebglNotice} /> : <GraphCanvas />}
          <Legend />
          <AIInputPanel />
        </main>
        {aiResultOpen ? (
          <AIResultPanel onApply={handleApplyAI} />
        ) : (
          <NodePanel />
        )}
      </div>
      <AIDataManager />
      <KeyboardHelp open={kbdHelpOpen} onClose={() => setKbdHelpOpen(false)} />
      <WebGLNotice open={webglNoticeOpen} onClose={() => setWebglNoticeOpen(false)} />
      <AdminConfigPanel open={adminConfigOpen} onClose={() => setAdminConfigOpen(false)} />
      <SiteFooter compact />
    </div>
  );
}
