import { describe, it, expect } from 'vitest';
import { matchEntity, autoApplyImpacts, makeNewNode, ALIAS_TO_NODE } from '../engine/autoNode';
import { createDefaultGraph } from '../config/defaultGraph';
import type { AIAnalysisResult } from '../ai/types';

const graph = createDefaultGraph();

describe('autoNode 实体匹配', () => {
  it('别名精确匹配：上证 → ashare', () => {
    const m = matchEntity('上证指数', graph);
    expect(m.nodeId).toBe('ashare');
    expect(m.via).toBe('alias');
  });

  it('别名匹配大小写不敏感：BTC / 比特币', () => {
    expect(matchEntity('btc', graph).nodeId).toBe('btc');
    expect(matchEntity('比特币', graph).nodeId).toBe('btc');
    // 「COMEX黄金」通过「entity 包含名称」部分匹配命中黄金
    expect(matchEntity('COMEX黄金', graph).nodeId).toBe('gold');
    expect(matchEntity('COMEX黄金', graph).via).toBe('partial');
  });

  it('名称包含匹配', () => {
    // 「美联储·加息」包含「美联储」→ 别名命中 fedHike
    const m = matchEntity('美联储·加息', graph);
    expect(m.nodeId).toBeTruthy();
  });

  it('未知名返回 none', () => {
    expect(matchEntity('火星加密货币', graph).via).toBe('none');
  });

  it('空字符串返回 none', () => {
    expect(matchEntity('', graph).via).toBe('none');
  });
});

describe('autoNode 新建节点', () => {
  it('启发式猜类别与区域', () => {
    const n1 = makeNewNode('中国芯片', graph);
    expect(n1.category).toBe('sector'); // 未命中具体规则 → 默认行业板块
    expect(n1.region).toBe('cn'); // 含「中国」
    expect(n1.isBuiltin).toBe(false);
    expect(n1.description).toContain('AI');
  });

  it('采用 AI 建议的 category/region', () => {
    const n = makeNewNode('某新板块', graph, { name: '某新板块', category: 'crypto', region: 'intl', description: '测试' });
    expect(n.category).toBe('crypto');
    expect(n.region).toBe('intl');
    expect(n.description).toBe('测试');
  });

  it('id 唯一不冲突', () => {
    const n1 = makeNewNode('独特板块XYZ', graph);
    const graph2 = { ...graph, nodes: { ...graph.nodes, [n1.id]: n1 } };
    const n2 = makeNewNode('独特板块XYZ', graph2);
    expect(n2.id).not.toBe(n1.id);
  });
});

describe('autoApplyImpacts 综合', () => {
  it('匹配现有节点 + 新建节点 + 生成 ai 边', () => {
    const result: AIAnalysisResult = {
      summary: '测试',
      impacts: [
        { entity: '美元指数', direction: 'up', magnitude: 'strong' },
        { entity: '黄金', direction: 'down', magnitude: 'medium' },
        { entity: '火星币', direction: 'up', magnitude: 'weak', relatesTo: ['BTC'] },
      ],
      newNodes: [],
    };
    const out = autoApplyImpacts(graph, result);
    expect(out.matched.length).toBe(2); // 美元指数、黄金
    expect(out.created.length).toBe(1); // 火星币
    expect(out.created[0].node.isBuiltin).toBe(false);
    expect(out.newEdges.length).toBeGreaterThan(0);
    expect(out.newEdges.every((e) => e.origin === 'ai')).toBe(true);
  });

  it('relatesTo 指向存在的节点时建边', () => {
    const result: AIAnalysisResult = {
      summary: 't',
      impacts: [
        { entity: '美元指数', direction: 'up', magnitude: 'strong', relatesTo: ['黄金'] },
      ],
      newNodes: [],
    };
    const out = autoApplyImpacts(graph, result);
    expect(out.newEdges.some((e) => e.source === 'dxy' && e.target === 'gold')).toBe(true);
    expect(out.newEdges[0].weight).toBe(0.3); // up → 正权重
  });

  it('down 方向生成负权重边', () => {
    const result: AIAnalysisResult = {
      summary: 't',
      impacts: [{ entity: '黄金', direction: 'down', magnitude: 'medium', relatesTo: ['美元指数'] }],
      newNodes: [],
    };
    const out = autoApplyImpacts(graph, result);
    expect(out.newEdges[0].weight).toBe(-0.3);
  });
});
