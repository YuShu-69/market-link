import { useEffect, useRef } from 'react';
import GraphCanvas from './components/GraphCanvas';
import GraphCanvas3D from './components/GraphCanvas3D';
import NodePanel from './components/NodePanel';
import Toolbar from './components/Toolbar';
import Legend from './components/Legend';
import { useGraphStore } from './store/graphStore';
import { MockDataSource } from './datasource/MockDataSource';
import { registerDataSource } from './datasource/DataSource';
import { SCENARIOS } from './datasource/DataSource';

export default function App() {
  const viewMode = useGraphStore((s) => s.viewMode);
  const mode = useGraphStore((s) => s.mode);
  const datasourceMode = useGraphStore((s) => s.datasourceMode);
  const graph = useGraphStore((s) => s.graph);
  const applyQuotes = useGraphStore((s) => s.applyQuotes);
  const applyScenarioBaseline = useGraphStore((s) => s.applyScenarioBaseline);
  const dsRef = useRef<MockDataSource | null>(null);

  // 注册模拟数据源（可拔插演示）
  useEffect(() => {
    const ids = Object.keys(useGraphStore.getState().graph.nodes);
    const ds = new MockDataSource(ids, 5000);
    registerDataSource(ds);
    dsRef.current = ds;
    // 初始注入一帧模拟行情，避免全图灰暗、便于直观看到配色与联动
    ds.getQuotes().then((quotes) => useGraphStore.getState().applyQuotes(quotes));
    return () => { dsRef.current = null; };
  }, []);

  // 模拟行情模式：订阅数据源推送，直接覆盖涨跌幅
  useEffect(() => {
    if (mode !== 'simulation' || !dsRef.current) return;
    const ds = dsRef.current;
    if (Object.keys(SCENARIOS).includes(datasourceMode)) {
      ds.setScenario(datasourceMode);
      applyScenarioBaseline(SCENARIOS[datasourceMode]);
    } else {
      ds.setMode('random');
    }
    const unsub = ds.subscribe((quotes) => applyQuotes(quotes));
    return unsub;
  }, [mode, datasourceMode, applyQuotes, applyScenarioBaseline]);

  // 节点规模变化时同步给数据源
  useEffect(() => {
    if (dsRef.current) dsRef.current = new MockDataSource(Object.keys(graph.nodes), 5000);
  }, [Object.keys(graph.nodes).length]);

  const handleApplyScenario = (baseline: Record<string, number>) => {
    applyScenarioBaseline(baseline);
  };

  return (
    <div className="app">
      <Toolbar onApplyScenario={handleApplyScenario} />
      <div className="workspace">
        <main className="canvas-wrap">
          {viewMode === '3d' ? <GraphCanvas3D /> : <GraphCanvas />}
          <Legend />
        </main>
        <NodePanel />
      </div>
    </div>
  );
}
