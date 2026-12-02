/**
 * AI 数据管理面板（V2-T8/T9 前端入口）：
 * - 查看跨会话持久化的 AI 变更记录（点击展开完整分析 + 节点/边明细）
 * - 复演：把历史变更重新落图，恢复刷新后消失的新增板块
 * - 回撤到某条记录之前 / 清除某条记录 / 清空全部
 * - 查看分析日志（输入、原始/修正输出、是否应用、耗时）
 * 由工具栏「AI 数据」按钮打开。
 */
import { useEffect, useState } from 'react';
import { useAIStore } from '../store/aiStore';
import { useGraphStore } from '../store/graphStore';
import { clearAllChanges, deleteChange, rollbackChange, type ChangeRecord, type LogRecord } from '../ai/client';
import type { AIAnalysisResult } from '../ai/types';
import type { MarketNode, MarketEdge } from '../types';

const DIR_LABEL: Record<string, string> = { up: '利好 ↑', down: '利空 ↓', neutral: '中性 →' };
const MAG_LABEL: Record<string, string> = { weak: '弱', medium: '中', strong: '强' };

export default function AIDataManager() {
  const managerOpen = useAIStore((s) => s.managerOpen);
  const setManagerOpen = useAIStore((s) => s.setManagerOpen);
  const changes = useAIStore((s) => s.changes);
  const logs = useAIStore((s) => s.logs);
  const refreshChanges = useAIStore((s) => s.refreshChanges);
  const refreshLogs = useAIStore((s) => s.refreshLogs);
  const replayChange = useGraphStore((s) => s.replayChange);

  const [expanded, setExpanded] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (managerOpen) {
      refreshChanges();
      refreshLogs();
    }
  }, [managerOpen, refreshChanges, refreshLogs]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  if (!managerOpen) return null;

  const fmtTime = (ts: number) => new Date(ts).toLocaleString('zh-CN', { hour12: false });

  const handleReplay = (ch: ChangeRecord) => {
    const r = replayChange({
      addedNodes: (ch.addedNodes || []) as MarketNode[],
      addedEdges: (ch.addedEdges || []) as MarketEdge[],
      modifiedNodes: ch.modifiedNodes || [],
    });
    setToast(`复演完成：恢复 ${r.restoredNodes} 节点 / ${r.restoredEdges} 边 / ${r.restoredChanges} 项涨跌`);
    // 关闭弹窗让用户直接看到脑图联动
    setManagerOpen(false);
  };

  return (
    <div className="modal-backdrop" onClick={() => setManagerOpen(false)}>
      <div className="ai-manager" onClick={(e) => e.stopPropagation()}>
        <div className="ai-manager-head">
          <h3>✦ AI 数据管理</h3>
          <button className="icon-btn" onClick={() => setManagerOpen(false)}>✕</button>
        </div>

        {toast && <div className="ai-toast">{toast}</div>}

        <div className="ai-manager-section">
          <div className="ai-manager-title">云端变更记录 <span className="ai-count">{changes.length} 条</span></div>
          {changes.length === 0 ? (
            <div className="ai-empty">暂无 AI 应用记录</div>
          ) : (
            <div className="ai-manager-list">
              {changes.map((ch) => {
                const isOpen = expanded === ch.id;
                const analysis = (ch.analysis || {}) as AIAnalysisResult;
                const impacts = Array.isArray(analysis.impacts) ? analysis.impacts : [];
                const newNodeList = Array.isArray(analysis.newNodes) ? analysis.newNodes : [];
                const addedNodes = (ch.addedNodes || []) as MarketNode[];
                const addedEdges = (ch.addedEdges || []) as MarketEdge[];
                const modified = ch.modifiedNodes || [];
                return (
                  <div key={ch.id} className={`ai-manager-item${isOpen ? ' expanded' : ''}`}>
                    <div className="ai-manager-row">
                      <div
                        className="ai-manager-item-main"
                        onClick={() => setExpanded(isOpen ? null : ch.id)}
                        title="点击展开完整详情"
                      >
                        <span className="ai-manager-item-time">#{ch.id} · {fmtTime(ch.createdAt)} · {ch.source}</span>
                        <span className="ai-manager-item-sum">{ch.summary}</span>
                        <span className="ai-manager-item-stat">
                          +{addedNodes.length} 节点 / +{addedEdges.length} 边 · {modified.length} 项修改 · {impacts.length} 条影响 · 点击展开 ▾
                        </span>
                      </div>
                      <div className="ai-manager-item-actions">
                        <button className="replay" onClick={() => handleReplay(ch)} title="重新应用此变更到脑图">复演</button>
                        <button onClick={async () => { await rollbackChange(ch.id); await refreshChanges(); }} title="回撤到此记录之前">回撤</button>
                        <button onClick={async () => { await deleteChange(ch.id); await refreshChanges(); }} title="清除此条">清除</button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="ai-manager-detail">
                        <div className="ai-detail-block">
                          <div className="ai-detail-title">完整分析总结</div>
                          <div className="ai-detail-text">{analysis.summary || ch.summary}</div>
                        </div>

                        {impacts.length > 0 && (
                          <div className="ai-detail-block">
                            <div className="ai-detail-title">影响板块（{impacts.length}）</div>
                            <div className="ai-detail-list">
                              {impacts.map((im, i) => (
                                <div key={i} className="ai-detail-line">
                                  <b>{im.entity}</b>
                                  <span className={`ai-dir ${im.direction}`}>{DIR_LABEL[im.direction] || im.direction}</span>
                                  <span className="ai-mag">{MAG_LABEL[im.magnitude] || im.magnitude}</span>
                                  {im.relatesTo && im.relatesTo.length > 0 && <span className="ai-rel">关联：{im.relatesTo.join('、')}</span>}
                                  {im.reason && <span className="ai-reason">{im.reason}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {newNodeList.length > 0 && (
                          <div className="ai-detail-block">
                            <div className="ai-detail-title">建议新增板块（{newNodeList.length}）</div>
                            <div className="ai-detail-list">
                              {newNodeList.map((n, i) => (
                                <div key={i} className="ai-detail-line">
                                  <b>{n.name}</b><span className="ai-mag">{n.category} · {n.region}</span>
                                  {n.description && <span className="ai-reason">{n.description}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="ai-detail-cols">
                          <div className="ai-detail-block">
                            <div className="ai-detail-title">实际新增节点（{addedNodes.length}）</div>
                            <div className="ai-detail-list">
                              {addedNodes.length === 0 ? <div className="ai-detail-empty">无</div> : addedNodes.map((n, i) => (
                                <div key={i} className="ai-detail-line"><b>{n.name}</b><span className="ai-mag">{n.id}</span></div>
                              ))}
                            </div>
                          </div>
                          <div className="ai-detail-block">
                            <div className="ai-detail-title">实际新增边（{addedEdges.length}）</div>
                            <div className="ai-detail-list">
                              {addedEdges.length === 0 ? <div className="ai-detail-empty">无</div> : addedEdges.map((e, i) => (
                                <div key={i} className="ai-detail-line"><b>{e.source} → {e.target}</b><span className="ai-mag">w={e.weight}</span></div>
                              ))}
                            </div>
                          </div>
                        </div>

                        {modified.length > 0 && (
                          <div className="ai-detail-block">
                            <div className="ai-detail-title">涨跌幅修改（{modified.length}）</div>
                            <div className="ai-detail-list">
                              {modified.map((m, i) => (
                                <div key={i} className="ai-detail-line">
                                  <b>{m.id}</b><span className="ai-mag">{m.before}% → {m.after}%</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <button
            className="ai-manager-clear"
            disabled={changes.length === 0}
            onClick={async () => {
              if (!confirm('确定清空全部 AI 变更记录与分析日志？此操作不可恢复。')) return;
              await clearAllChanges();
              await refreshChanges();
              await refreshLogs();
              useGraphStore.getState().reset();
            }}
          >清空全部 AI 数据</button>
        </div>

        <LogSection logs={logs} />
      </div>
    </div>
  );
}

function LogSection({ logs }: { logs: LogRecord[] }) {
  return (
    <div className="ai-manager-section">
      <div className="ai-manager-title">分析日志 <span className="ai-count">{logs.length} 条</span></div>
      {logs.length === 0 ? (
        <div className="ai-empty">暂无分析日志</div>
      ) : (
        <div className="ai-manager-list">
          {logs.map((lg) => (
            <div key={lg.id} className="ai-manager-item">
              <div className="ai-manager-item-main">
                <span className="ai-manager-item-time">#{lg.id} · {new Date(lg.createdAt).toLocaleString('zh-CN', { hour12: false })}</span>
                <span className="ai-manager-item-sum">{lg.inputContent.slice(0, 80)}</span>
                <span className="ai-manager-item-stat">
                  {lg.inputType} · 模型 {lg.model || '—'} · {lg.durationMs}ms · {lg.applied ? '已应用' : '未应用'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
