/**
 * AI 结果预览与修正面板。
 * - 展示 summary + impacts 列表
 * - 每条可改方向（up/down/neutral）、强度（weak/medium/strong）、忽略
 * - 展示自动补节点预览
 * - 确认后调用 onApply(results) 应用到脑图
 * 2D/3D 通用。
 */
import { useAIStore } from '../store/aiStore';
import { useGraphStore } from '../store/graphStore';
import { matchEntity } from '../engine/autoNode';
import type { AIAnalysisResult, Impact } from '../ai/types';
import { MAGNITUDE_TO_PERCENT } from '../ai/types';

interface ApplyResult {
  raw: AIAnalysisResult;
  revised: AIAnalysisResult;
  ignored: Record<string, boolean>;
  nodeIncluded: Record<string, boolean>;
}

export default function AIResultPanel({ onApply }: { onApply: (r: ApplyResult) => Promise<void> }) {
  const resultOpen = useAIStore((s) => s.resultOpen);
  const revised = useAIStore((s) => s.revisedResult);
  const ignored = useAIStore((s) => s.ignored);
  const meta = useAIStore((s) => s.meta);
  const updateImpact = useAIStore((s) => s.updateImpact);
  const toggleIgnore = useAIStore((s) => s.toggleIgnore);
  const nodeIncluded = useAIStore((s) => s.nodeIncluded);
  const toggleNodeInclude = useAIStore((s) => s.toggleNodeInclude);
  const closeResult = useAIStore((s) => s.closeResult);
  const resetAnalysis = useAIStore((s) => s.resetAnalysis);
  const graph = useGraphStore((s) => s.graph);

  if (!resultOpen || !revised) return null;

  const includedNodes = revised.newNodes.filter((n) => nodeIncluded[n.name] !== false);
  const activeCount = revised.impacts.filter(
    (i) => !ignored[i.entity] && !revised.newNodes.some((n) => n.name === i.entity && nodeIncluded[n.name] === false),
  ).length;

  return (
    <div className="ai-result-panel">
      <div className="ai-result-head">
        <span className="ai-result-title">✦ AI 分析结果</span>
        <button className="icon-btn" onClick={closeResult} title="关闭">✕</button>
      </div>

      <div className="ai-summary">
        <div className="ai-summary-label">一句话总结</div>
        <div className="ai-summary-text">{revised.summary}</div>
        {meta && <div className="ai-meta">模型 {meta.provider} · {meta.durationMs}ms</div>}
      </div>

      <div className="ai-section-label">影响板块 <span className="ai-count">{activeCount}/{revised.impacts.length} 条生效</span></div>
      <div className="ai-impact-list">
        {revised.impacts.map((impact, idx) => (
          <ImpactRow
            key={`${impact.entity}-${idx}`}
            impact={impact}
            isIgnored={!!ignored[impact.entity]}
            onUpdate={(patch) => updateImpact(idx, patch)}
            onToggleIgnore={() => toggleIgnore(impact.entity)}
          />
        ))}
      </div>

      {revised.newNodes.length > 0 && (
        <>
          <div className="ai-section-label">
            AI 建议新增板块 <span className="ai-count">已选 {includedNodes.length}/{revised.newNodes.length}</span>
          </div>
          <div className="ai-newnodes">
            {revised.newNodes.map((n, idx) => {
              const checked = nodeIncluded[n.name] !== false;
              const dupMatch = matchEntity(n.name, graph);
              const isDup = !!dupMatch.nodeId;
              return (
                <label key={idx} className={`ai-newnode${checked ? '' : ' unchecked'}${isDup ? ' duplicate' : ''}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleNodeInclude(n.name)}
                  />
                  <span className="ai-newnode-body">
                    <span className="ai-newnode-name">{n.name}</span>
                    <span className="ai-newnode-meta">{n.category} · {n.region}</span>
                    {isDup && (
                      <span className="ai-newnode-dup">⚠ 与现有「{graph.nodes[dupMatch.nodeId!]?.name}」相似，建议不新增</span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </>
      )}

      <div className="ai-result-actions">
        <button className="btn-ghost" onClick={resetAnalysis}>放弃</button>
        <button
          className="ai-apply-btn"
          disabled={activeCount === 0}
          onClick={async () => {
            await onApply({ raw: useAIStore.getState().rawResult!, revised, ignored, nodeIncluded: useAIStore.getState().nodeIncluded });
          }}
        >
          ✓ 应用到脑图（{activeCount} 条）
        </button>
      </div>
      <div className="ai-disclaimer">AI 结果仅供参考，请逐条核对后应用。本工具不构成投资建议。</div>
    </div>
  );
}

function ImpactRow({
  impact, isIgnored, onUpdate, onToggleIgnore,
}: {
  impact: Impact;
  isIgnored: boolean;
  onUpdate: (patch: Partial<Pick<Impact, 'direction' | 'magnitude'>>) => void;
  onToggleIgnore: () => void;
}) {
  const arrows: Record<string, string> = { up: '↑', down: '↓', neutral: '→' };
  return (
    <div className={`ai-impact-row${isIgnored ? ' ignored' : ''}`}>
      <div className="ai-impact-main">
        <span className="ai-impact-entity">{impact.entity}</span>
        <span className="ai-impact-arrow">{arrows[impact.direction]}</span>
        <span className="ai-impact-percent">±{MAGNITUDE_TO_PERCENT[impact.magnitude]}%</span>
        {impact.reason && <span className="ai-impact-reason" title={impact.reason}>{impact.reason}</span>}
      </div>
      <div className="ai-impact-controls">
        <select value={impact.direction} onChange={(e) => onUpdate({ direction: e.target.value as Impact['direction'] })} title="方向">
          <option value="up">利好 ↑</option>
          <option value="down">利空 ↓</option>
          <option value="neutral">中性 →</option>
        </select>
        <select value={impact.magnitude} onChange={(e) => onUpdate({ magnitude: e.target.value as Impact['magnitude'] })} title="强度">
          <option value="weak">弱 0.5%</option>
          <option value="medium">中 2%</option>
          <option value="strong">强 5%</option>
        </select>
        <button className={`ai-ignore-btn${isIgnored ? ' active' : ''}`} onClick={onToggleIgnore} title={isIgnored ? '恢复' : '忽略'}>
          {isIgnored ? '↺' : '🚫'}
        </button>
      </div>
    </div>
  );
}
