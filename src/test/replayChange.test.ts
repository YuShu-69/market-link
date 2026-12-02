import { describe, it, expect, beforeEach } from 'vitest';
import { useGraphStore } from '../store/graphStore';
import type { MarketNode, MarketEdge } from '../types';

function aiNode(id: string, name: string): MarketNode {
  return { id, name, category: 'sector', region: 'cn', changePercent: 0, isBuiltin: false };
}
function aiEdge(id: string, source: string, target: string): MarketEdge {
  return { id, source, target, weight: 0.3, origin: 'ai' };
}

describe('graphStore.replayChange 复演历史变更', () => {
  beforeEach(() => {
    useGraphStore.getState().reset();
  });

  it('恢复新增节点与边', () => {
    const before = useGraphStore.getState().graph;
    expect(before.nodes['ai_replayA']).toBeUndefined();

    const r = useGraphStore.getState().replayChange({
      addedNodes: [aiNode('ai_replayA', '复演板块A')],
      addedEdges: [aiEdge('ai_edge_replayA', 'ai_replayA', 'gold')],
      modifiedNodes: [],
    });

    expect(r.restoredNodes).toBe(1);
    expect(r.restoredEdges).toBe(1);
    const after = useGraphStore.getState().graph;
    expect(after.nodes['ai_replayA']?.name).toBe('复演板块A');
    expect(after.edges.some((e) => e.id === 'ai_edge_replayA')).toBe(true);
  });

  it('重复复演不叠加节点/边（幂等）', () => {
    const payload = {
      addedNodes: [aiNode('ai_replayB', '复演板块B')],
      addedEdges: [aiEdge('ai_edge_replayB', 'ai_replayB', 'gold')],
      modifiedNodes: [] as Array<{ id: string; before: number; after: number }>,
    };
    useGraphStore.getState().replayChange(payload);
    const r2 = useGraphStore.getState().replayChange(payload);
    expect(r2.restoredNodes).toBe(0);
    expect(r2.restoredEdges).toBe(0);
    const after = useGraphStore.getState().graph;
    expect(Object.values(after.nodes).filter((n) => n.id === 'ai_replayB').length).toBe(1);
    expect(after.edges.filter((e) => e.id === 'ai_edge_replayB').length).toBe(1);
  });

  it('复演进入撤销栈，可 undo 回到复演前', () => {
    const beforeIds = Object.keys(useGraphStore.getState().graph.nodes).length;
    useGraphStore.getState().replayChange({
      addedNodes: [aiNode('ai_replayC', '复演板块C')],
      addedEdges: [],
      modifiedNodes: [],
    });
    expect(Object.keys(useGraphStore.getState().graph.nodes).length).toBe(beforeIds + 1);
    useGraphStore.getState().undo();
    expect(useGraphStore.getState().graph.nodes['ai_replayC']).toBeUndefined();
  });
});
