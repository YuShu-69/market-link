import { useEffect, useState } from 'react';
import { useGraphStore } from '../store/graphStore';
import { CATEGORY_MAP } from '../config/categories';
import { getNodeDescription } from '../config/descriptions';
import { getNodeColor, getDirectionArrow, formatChange } from '../engine/color';
import type { TraceStep } from '../types';

/** 递归展开溯源链，返回从触发根到当前节点的路径描述 */
function buildTracePath(nodeId: string, traces: Record<string, TraceStep[]>): string[] {
  const paths: string[] = [];
  const steps = traces[nodeId] ?? [];
  for (const step of steps) {
    if (!step.parentId) continue;
    const upstream = buildTracePath(step.parentId, traces);
    const seg = `${step.parentId} --(w ${step.edgeId})--> ${nodeId}: ${step.contribution >= 0 ? '+' : ''}${step.contribution.toFixed(2)}%`;
    paths.push(...(upstream.length ? upstream.map((p) => `${p}  →  ${seg}`) : [seg]));
  }
  return paths.slice(0, 5); // 最多展示 5 条路径
}

export default function NodePanel() {
  const selectedId = useGraphStore((s) => s.selectedId);
  const graph = useGraphStore((s) => s.graph);
  const traces = useGraphStore((s) => s.traces);
  const setNodeChange = useGraphStore((s) => s.setNodeChange);
  const selectNode = useGraphStore((s) => s.selectNode);
  const toggleNodeHidden = useGraphStore((s) => s.toggleNodeHidden);
  const deleteNode = useGraphStore((s) => s.deleteNode);
  const nodes = useGraphStore((s) => s.graph.nodes);

  const node = selectedId ? graph.nodes[selectedId] : null;
  const [draft, setDraft] = useState<number>(0);
  const [input, setInput] = useState('');
  const [showDesc, setShowDesc] = useState(false);

  useEffect(() => {
    if (node) {
      setDraft(node.changePercent);
      setInput(node.changePercent.toFixed(2));
    }
    setShowDesc(false); // 切换节点时收起释义卡
  }, [selectedId, node?.changePercent]);

  // 释义兜底：节点自带 description 优先，否则按 id 从内置释义库取（兼容旧场景数据）
  const description = node ? getNodeDescription(node.id, node.description) : undefined;

  if (!node) {
    return (
      <aside className="node-panel empty">
        <div className="panel-hint">
          <span className="hint-icon">◉</span>
          <p>点击脑图中的任意节点</p>
          <p className="hint-sub">查看板块详情并手动调控涨跌幅</p>
        </div>
      </aside>
    );
  }

  const cat = CATEGORY_MAP[node.category];
  const tracePaths = buildTracePath(node.id, traces);
  const incoming = graph.edges.filter((e) => e.target === node.id);
  const outgoing = graph.edges.filter((e) => e.source === node.id);

  const apply = (value: number) => {
    const v = Math.max(-20, Math.min(20, value));
    setDraft(v);
    setInput(v.toFixed(2));
    setNodeChange(node.id, v);
  };

  return (
    <aside className="node-panel">
      <div className="panel-head">
        <div className="node-title-row">
          <span
            className="node-swatch"
            style={{ background: getNodeColor(node) }}
          />
          <h2>{node.name}</h2>
          {description && (
            <button
              className={`desc-toggle ${showDesc ? 'active' : ''}`}
              onClick={() => setShowDesc((v) => !v)}
              title="这个板块是什么意思？"
              aria-label="查看板块释义"
              aria-expanded={showDesc}
            >?</button>
          )}
          <button className="icon-btn" onClick={() => selectNode(null)} title="关闭">✕</button>
        </div>
        <div className="node-meta">
          <span className="tag" style={{ borderColor: cat.color, color: cat.color }}>{cat.icon} {cat.label}</span>
          <span className="tag">{node.region === 'cn' ? '国内·红涨绿跌' : '国际·蓝涨红跌'}</span>
          {node.isBuiltin && <span className="tag muted">内置</span>}
        </div>
        {description && showDesc && (
          <div className="desc-card">
            <div className="desc-card-head">
              <span className="desc-card-icon">💡</span>
              <span>板块释义</span>
              <button className="desc-card-close" onClick={() => setShowDesc(false)} title="收起">✕</button>
            </div>
            <p>{description}</p>
          </div>
        )}
      </div>

      <section className="panel-section">
        <div className="section-label">当前涨跌幅</div>
        <div className="change-display" style={{ color: getNodeColor(node) }}>
          {getDirectionArrow(node.changePercent)} {formatChange(node.changePercent)}
        </div>
      </section>

      <section className="panel-section">
        <div className="section-label">手动调控 <span className="hint-inline">拖动滑块或输入精确值</span></div>
        <input
          type="range"
          min={-20}
          max={20}
          step={0.1}
          value={draft}
          onChange={(e) => apply(parseFloat(e.target.value))}
          className="slider"
        />
        <div className="input-row">
          <input
            type="number"
            min={-20}
            max={20}
            step={0.1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onBlur={() => { const v = parseFloat(input); if (!isNaN(v)) apply(v); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { const v = parseFloat(input); if (!isNaN(v)) apply(v); } }}
            className="num-input"
          />
          <span className="unit">%</span>
          <button className="quick-btn" onClick={() => apply(parseFloat(input) || 0)}>应用</button>
        </div>
        <div className="quick-row">
          <button onClick={() => apply(-5)}>-5%</button>
          <button onClick={() => apply(-2)}>-2%</button>
          <button onClick={() => apply(0)}>归零</button>
          <button onClick={() => apply(2)}>+2%</button>
          <button onClick={() => apply(5)}>+5%</button>
        </div>
      </section>

      <section className="panel-section">
        <div className="section-label">传导关系 <span className="hint-inline">入 {incoming.length} · 出 {outgoing.length}</span></div>
        <div className="relation-list">
          {outgoing.slice(0, 8).map((e) => (
            <div key={e.id} className="relation-item">
              <span className="rel-dir">→</span>
              <span>{nodes[e.target]?.name ?? e.target}</span>
              <span className={e.weight >= 0 ? 'w-pos' : 'w-neg'}>{e.weight >= 0 ? '+' : ''}{e.weight}</span>
            </div>
          ))}
          {incoming.slice(0, 8).map((e) => (
            <div key={e.id} className="relation-item">
              <span className="rel-dir in">←</span>
              <span>{nodes[e.source]?.name ?? e.source}</span>
              <span className={e.weight >= 0 ? 'w-pos' : 'w-neg'}>{e.weight >= 0 ? '+' : ''}{e.weight}</span>
            </div>
          ))}
          {incoming.length === 0 && outgoing.length === 0 && <div className="muted">暂无关联</div>}
        </div>
      </section>

      <section className="panel-section">
        <div className="section-label">为何涨跌 · 溯源链</div>
        {tracePaths.length > 0 ? (
          <div className="trace-list">
            {tracePaths.map((p, i) => <div key={i} className="trace-item">↳ {p}</div>)}
          </div>
        ) : (
          <div className="muted">该节点未被传导路径影响（可手动调控它观察传导）</div>
        )}
      </section>

      <section className="panel-section actions">
        <button onClick={() => toggleNodeHidden(node.id)}>{node.hidden ? '显示节点' : '隐藏节点'}</button>
        {!node.isBuiltin && <button className="danger" onClick={() => deleteNode(node.id)}>删除节点</button>}
      </section>
    </aside>
  );
}
