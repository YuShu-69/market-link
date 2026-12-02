/**
 * 自动补节点 + 关联推断（V2-T6）。
 * - entity 与现有节点做模糊匹配：别名表 → 精确 → 包含 → 去后缀包含
 * - 无匹配：依据 AIAnalysisResult.newNodes 或启发式创建新节点（isBuiltin=false）
 * - 按 relatesTo 建关联边（origin='ai'），标注「AI 新增」
 * 不直接改 store，返回待应用的结果，由 applyAnalysis 统一写入（保证一次撤销）。
 */
import type { GraphState, MarketNode, MarketEdge, Category, Region } from '../types';
import type { AIAnalysisResult, Impact, NewNodeSuggestion } from '../ai/types';

/** 别名表：AI entity 常见写法 → 内置节点 id（优先匹配） */
export const ALIAS_TO_NODE: Record<string, string> = {
  // 权益
  '上证指数': 'ashare', '上证': 'ashare', 'a股': 'ashare', '沪指': 'ashare', '中国股市': 'ashare',
  '沪深300': 'csi300', '创业板': 'gem', '恒生': 'hsi', '恒指': 'hsi', '港股': 'hstech',
  '标普500': 'sp500', '标普': 'sp500', '美股': 'nasdaq', '纳斯达克': 'nasdaq', '纳指': 'nasdaq', '道指': 'dji',
  '日经': 'nikkei', '新兴市场': 'emerging',
  // 债券利率
  '美债收益率': 'ust10y', '美债': 'ust10y', '10年美债': 'ust10y', '美债10年': 'ust10y',
  '中国国债': 'cgb10y', '中债': 'cgb10y', '加息预期': 'rateExpect', '利率预期': 'rateExpect',
  '信用利差': 'creditSpread',
  // 外汇
  '美元指数': 'dxy', '美元': 'dxy', 'dxy': 'dxy', '人民币': 'cny', '人民币汇率': 'cny', '汇率': 'cny',
  '欧元': 'eur', '日元': 'jpy', '英镑': 'gbp',
  // 贵金属
  '黄金': 'gold', '金': 'gold', '白银': 'silver', '铂金': 'platinum', '钯金': 'palladium',
  // 工业金属
  '铜': 'copper', '铝': 'aluminum', '碳酸锂': 'lithium', '锂': 'lithium', '稀土': 'rareEarth', '铁矿石': 'ironOre',
  // 能源
  '原油': 'wti', 'wti': 'wti', '布伦特': 'brent', '天然气': 'natgas', '煤炭': 'coal', '电力': 'power',
  // 政策宏观
  '美联储': 'fedHike', '美联储加息': 'fedHike', '加息': 'fedHike', '降息': 'fedHike',
  '中国央行': 'pboc', '央行': 'pboc', '降准': 'pboc', '非农': 'nfp', '非农数据': 'nfp',
  '通胀': 'inflation', '通胀预期': 'inflation', 'cpi': 'inflation', 'ppi': 'inflation',
  'pmi': 'pmi', 'gdp': 'gdp', '地缘政治': 'geopolitics', '地缘': 'geopolitics', '财政政策': 'fiscal',
  // 金融机构
  '券商': 'broker', '银行': 'bank', '保险': 'insurer',
  // 加密
  'btc': 'btc', '比特币': 'btc', 'eth': 'eth', '以太坊': 'eth', '稳定币': 'stablecoin', '山寨币': 'altcoin',
  // 行业
  '半导体': 'semiconductor', '芯片': 'semiconductor', '算力': 'aiCompute', 'ai': 'aiCompute', '人工智能': 'aiCompute',
  '新能源': 'newEnergy', '光伏': 'newEnergy', '锂电': 'newEnergy', '地产': 'realEstate', '房地产': 'realEstate',
  '军工': 'defense', '消费': 'consumer', '白酒': 'consumer', '医药': 'pharma', '汽车': 'auto',
};

const VALID_CATEGORIES: Category[] = ['equity', 'bond', 'fx', 'precious_metal', 'industrial_metal', 'energy', 'policy', 'finance', 'crypto', 'sector'];
const VALID_REGIONS: Region[] = ['cn', 'intl'];

export interface MatchResult {
  nodeId: string | null;
  /** 匹配方式，便于调试与日志 */
  via: 'alias' | 'exact' | 'includes' | 'partial' | 'none';
}

/** entity → 现有节点匹配 */
export function matchEntity(entity: string, graph: GraphState): MatchResult {
  const key = entity.trim().toLowerCase();
  if (!key) return { nodeId: null, via: 'none' };

  // 1) 别名表
  if (ALIAS_TO_NODE[key] && graph.nodes[ALIAS_TO_NODE[key]]) {
    return { nodeId: ALIAS_TO_NODE[key], via: 'alias' };
  }

  const nodes = Object.values(graph.nodes);
  // 2) 名称精确（大小写不敏感）
  const exact = nodes.find((n) => n.name.toLowerCase() === key);
  if (exact) return { nodeId: exact.id, via: 'exact' };

  // 3) 名称包含 entity
  const inc = nodes.find((n) => n.name.toLowerCase().includes(key));
  if (inc) return { nodeId: inc.id, via: 'includes' };

  // 4) entity 包含名称（如「COMEX黄金」包含「黄金」）
  const part = nodes.find((n) => key.includes(n.name.toLowerCase()));
  if (part) return { nodeId: part.id, via: 'partial' };

  return { nodeId: null, via: 'none' };
}

/** 根据 AI 建议 / 启发式创建新节点（不写入 store） */
export function makeNewNode(name: string, graph: GraphState, suggestion?: NewNodeSuggestion): MarketNode {
  let id = 'ai_' + name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '').slice(0, 20);
  // 避免 id 冲突
  let suffix = 1;
  while (graph.nodes[id]) id = `${id}_${suffix++}`;

  const category: Category = suggestion && VALID_CATEGORIES.includes(suggestion.category as Category)
    ? (suggestion.category as Category)
    : guessCategory(name);
  const region: Region = suggestion && VALID_REGIONS.includes(suggestion.region)
    ? suggestion.region
    : guessRegion(name);

  return {
    id,
    name: name.trim(),
    category,
    region,
    changePercent: 0,
    isBuiltin: false,
    description: suggestion?.description || `AI 根据新闻自动补充的板块：${name}`,
  };
}

/** 启发式猜类别 */
function guessCategory(name: string): Category {
  const n = name.toLowerCase();
  if (/股|沪|深|指|纳|标普|道指|恒生|日经|新兴/.test(n)) return 'equity';
  if (/债|利率|加息|降息|lpr|mlf/.test(n)) return 'bond';
  if (/美元|人民币|欧元|日元|英镑|汇率|外汇/.test(n)) return 'fx';
  if (/金|银|铂|钯/.test(n)) return 'precious_metal';
  if (/铜|铝|锂|稀土|铁矿|锌|镍/.test(n)) return 'industrial_metal';
  if (/油|气|煤|电|能源/.test(n)) return 'energy';
  if (/央行|美联储|政策|cpi|ppi|pmi|gdp|非农|通胀|地缘|财政/.test(n)) return 'policy';
  if (/券商|银行|保险|金融机构/.test(n)) return 'finance';
  if (/btc|eth|比特币|以太坊|加密|稳定币|山寨/.test(n)) return 'crypto';
  return 'sector';
}

/** 启发式猜区域 */
function guessRegion(name: string): Region {
  return /中国|A股|人民币|沪|深|央行|降准|lpr|mlf|国内|白酒|地产/i.test(name) ? 'cn' : 'intl';
}

export interface AutoNodeResult {
  /** 已匹配的现有节点 → impact */
  matched: Array<{ nodeId: string; impact: Impact }>;
  /** 新建节点 → impact */
  created: Array<{ node: MarketNode; impact: Impact }>;
  /** 新建边（origin='ai'） */
  newEdges: MarketEdge[];
}

/**
 * 对一批 impacts 做匹配/补节点，并推断关联边。
 */
export function autoApplyImpacts(
  graph: GraphState,
  result: AIAnalysisResult,
): AutoNodeResult {
  const matched: AutoNodeResult['matched'] = [];
  const created: AutoNodeResult['created'] = [];
  const allNodes: MarketNode[] = [...Object.values(graph.nodes)];
  const nodeIndex = new Map<string, MarketNode>();

  // AI 建议的新节点先建（供 relatesTo 引用）
  const suggestionByName = new Map(result.newNodes.map((s) => [s.name.toLowerCase(), s]));

  for (const impact of result.impacts) {
    const m = matchEntity(impact.entity, graph);
    if (m.nodeId) {
      matched.push({ nodeId: m.nodeId, impact });
      nodeIndex.set(impact.entity.toLowerCase(), graph.nodes[m.nodeId]);
      continue;
    }
    // 无匹配 → 创建节点
    const suggestion = suggestionByName.get(impact.entity.toLowerCase());
    const node = makeNewNode(impact.entity, graph, suggestion);
    // 避免同名重复创建
    const existing = allNodes.find((n) => n.name.toLowerCase() === node.name.toLowerCase());
    if (existing) {
      matched.push({ nodeId: existing.id, impact });
      nodeIndex.set(impact.entity.toLowerCase(), existing);
    } else {
      created.push({ node, impact });
      allNodes.push(node);
      nodeIndex.set(impact.entity.toLowerCase(), node);
    }
  }

  // 推断关联边：impacts 之间按 relatesTo 或默认两两相连（同向/反向由方向决定）
  const newEdges: MarketEdge[] = [];
  const edgeKeys = new Set<string>();
  for (const impact of result.impacts) {
    const src = nodeIndex.get(impact.entity.toLowerCase());
    if (!src) continue;
    const relates = impact.relatesTo || [];
    /** 先查本次 nodeIndex，再兜底匹配全图现有节点 */
    const resolve = (name: string): MarketNode | null => {
      const hit = nodeIndex.get(name.toLowerCase());
      if (hit) return hit;
      const m = matchEntity(name, graph);
      return m.nodeId ? graph.nodes[m.nodeId] : null;
    };
    // 若有明确 relatesTo，只连这些；否则连「方向相反」的板块（体现传导）
    const targets = relates.length > 0
      ? relates.map(resolve).filter(Boolean)
      : result.impacts
          .filter((other) => other.entity !== impact.entity && other.direction !== impact.direction)
          .map((other) => resolve(other.entity))
          .filter(Boolean);
    for (const tgt of targets as MarketNode[]) {
      if (tgt.id === src.id) continue;
      const key = `${src.id}->${tgt.id}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      newEdges.push({
        id: `ai_edge_${src.id}_${tgt.id}`,
        source: src.id,
        target: tgt.id,
        weight: impact.direction === 'down' ? -0.3 : 0.3,
        origin: 'ai',
      });
    }
  }

  return { matched, created, newEdges };
}
