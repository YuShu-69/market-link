import type { Category, GraphState, MarketEdge, MarketNode, Region, TriggerDirection } from '../types';
import { NODE_DESCRIPTIONS } from './descriptions';

/** 节点种子：[id, 显示名, 类别, 区域] */
type NodeSeed = [string, string, Category, Region];

const NODE_SEEDS: NodeSeed[] = [
  // 权益市场
  ['ashare', 'A股·上证指数', 'equity', 'cn'],
  ['csi300', '沪深300', 'equity', 'cn'],
  ['gem', '创业板指', 'equity', 'cn'],
  ['hk', '恒生指数', 'equity', 'cn'],
  ['hktech', '恒生科技', 'equity', 'cn'],
  ['sp500', '标普500', 'equity', 'intl'],
  ['nasdaq', '纳斯达克', 'equity', 'intl'],
  ['dow', '道琼斯', 'equity', 'intl'],
  ['dax', '德国DAX', 'equity', 'intl'],
  ['nikkei', '日经225', 'equity', 'intl'],
  ['emerging', '新兴市场', 'equity', 'intl'],
  // 债券与利率
  ['ust10y', '美债收益率·10Y', 'bond', 'intl'],
  ['ust2y', '美债收益率·2Y', 'bond', 'intl'],
  ['cgb10y', '中国国债·10Y', 'bond', 'cn'],
  ['rateExpect', '加息预期', 'bond', 'intl'],
  ['creditSpread', '信用利差', 'bond', 'intl'],
  // 外汇
  ['dxy', '美元指数', 'fx', 'intl'],
  ['cny', '人民币汇率', 'fx', 'cn'],
  ['eur', '欧元', 'fx', 'intl'],
  ['jpy', '日元', 'fx', 'intl'],
  ['gbp', '英镑', 'fx', 'intl'],
  // 贵金属
  ['gold', '黄金', 'precious_metal', 'intl'],
  ['silver', '白银', 'precious_metal', 'intl'],
  ['platinum', '铂金', 'precious_metal', 'intl'],
  ['palladium', '钯金', 'precious_metal', 'intl'],
  // 工业金属/商品
  ['copper', '铜', 'industrial_metal', 'intl'],
  ['aluminum', '铝', 'industrial_metal', 'intl'],
  ['lithium', '碳酸锂', 'industrial_metal', 'cn'],
  ['rareEarth', '稀土', 'industrial_metal', 'cn'],
  ['ironOre', '铁矿石', 'industrial_metal', 'intl'],
  // 能源
  ['oil', '原油·WTI', 'energy', 'intl'],
  ['brent', '布伦特原油', 'energy', 'intl'],
  ['gas', '天然气', 'energy', 'intl'],
  ['coal', '煤炭', 'energy', 'cn'],
  ['power', '电力', 'energy', 'cn'],
  // 政策与宏观
  ['fed', '美联储·加息', 'policy', 'intl'],
  ['pboc', '中国央行·降准降息', 'policy', 'cn'],
  ['nonfarm', '非农数据', 'policy', 'intl'],
  ['inflation', '通胀预期', 'policy', 'intl'],
  ['cpi', 'CPI/PPI', 'policy', 'intl'],
  ['pmi', 'PMI', 'policy', 'cn'],
  ['gdp', 'GDP', 'policy', 'cn'],
  ['geopolitics', '地缘政治', 'policy', 'intl'],
  ['fiscal', '财政政策', 'policy', 'cn'],
  // 金融机构
  ['broker', '券商', 'finance', 'cn'],
  ['bank', '银行', 'finance', 'cn'],
  ['insurance', '保险', 'finance', 'cn'],
  // 加密货币
  ['btc', 'BTC', 'crypto', 'intl'],
  ['eth', 'ETH', 'crypto', 'intl'],
  ['stablecoin', '稳定币', 'crypto', 'intl'],
  ['altcoin', '主流山寨币', 'crypto', 'intl'],
  // 行业板块
  ['semiconductor', '半导体', 'sector', 'cn'],
  ['ai', 'AI/算力', 'sector', 'cn'],
  ['newenergy', '新能源', 'sector', 'cn'],
  ['realestate', '地产', 'sector', 'cn'],
  ['military', '军工', 'sector', 'cn'],
  ['consumer', '消费', 'sector', 'cn'],
  ['pharma', '医药', 'sector', 'cn'],
  ['auto', '汽车', 'sector', 'cn'],
];

/** 专家规则种子：[触发, 被影响, 权重, 触发方向限定?] —— 前 16 条严格对应 PRD 5.2 */
type EdgeSeed = [string, string, number, TriggerDirection?];

const EDGE_SEEDS: EdgeSeed[] = [
  // —— PRD 5.2 专家规则层（16 条）——
  ['ust10y', 'dxy', 0.7],
  ['ust10y', 'gold', -0.6],
  ['dxy', 'gold', -0.6],
  ['dxy', 'btc', -0.5],
  ['fed', 'dxy', 0.6],
  ['fed', 'sp500', -0.5],
  ['fed', 'gold', -0.4],
  ['fed', 'emerging', -0.3],
  ['nonfarm', 'rateExpect', 0.5, 'up'],       // 非农超预期↑ → 加息预期↑
  ['oil', 'inflation', 0.5],
  ['inflation', 'gold', 0.5],                  // 抗通胀
  ['pboc', 'ashare', 0.5],
  ['pboc', 'realestate', 0.5],
  ['cny', 'ashare', -0.3, 'up'],               // 人民币贬值(汇率↑) → A股↓
  ['cny', 'gold', 0.4],                        // 人民币计价黄金
  ['btc', 'nasdaq', 0.4],                      // 风险偏好
  // —— 金融常识补充（13 条，丰富传导网络）——
  ['rateExpect', 'ust10y', 0.6],
  ['dxy', 'emerging', -0.4],
  ['inflation', 'ust10y', 0.4],
  ['gold', 'silver', 0.7],
  ['inflation', 'consumer', -0.3],
  ['ai', 'semiconductor', 0.6],
  ['newenergy', 'lithium', 0.6],
  ['realestate', 'bank', 0.4],
  ['geopolitics', 'gold', 0.5],
  ['geopolitics', 'oil', 0.4],
  ['fed', 'btc', -0.4],
  ['cgb10y', 'ashare', -0.3],
  ['copper', 'aluminum', 0.6],
  ['brent', 'oil', 0.8],
  // —— 板块内部联动（补全关联网络，避免孤立节点）——
  // 权益市场内部
  ['ashare', 'csi300', 0.9],
  ['ashare', 'gem', 0.8],
  ['csi300', 'hk', 0.5],
  ['hk', 'hktech', 0.7],
  ['sp500', 'dow', 0.85],
  ['nasdaq', 'dax', 0.5],
  ['dax', 'nikkei', 0.45],
  // 债券与利率
  ['ust10y', 'ust2y', 0.75],
  ['fed', 'ust2y', 0.6],
  ['ust10y', 'creditSpread', -0.4],
  // 外汇
  ['dxy', 'eur', -0.7],
  ['dxy', 'jpy', -0.5],
  ['dxy', 'gbp', -0.6],
  ['cny', 'eur', 0.3],
  // 贵金属
  ['gold', 'platinum', 0.6],
  ['silver', 'palladium', 0.55],
  ['platinum', 'palladium', 0.6],
  // 工业金属
  ['copper', 'ironOre', 0.5],
  ['newenergy', 'rareEarth', 0.5],
  ['ai', 'rareEarth', 0.35],
  ['lithium', 'rareEarth', 0.4],
  // 能源
  ['oil', 'gas', 0.5],
  ['coal', 'power', 0.5],
  ['gas', 'power', 0.4],
  ['oil', 'coal', 0.45],
  // 宏观数据
  ['cpi', 'inflation', 0.8],
  ['pmi', 'ashare', 0.45],
  ['gdp', 'ashare', 0.4],
  ['fiscal', 'newenergy', 0.5],
  // 金融机构
  ['ashare', 'broker', 0.7],
  ['csi300', 'insurance', 0.5],
  // 加密货币
  ['btc', 'eth', 0.85],
  ['eth', 'altcoin', 0.8],
  ['btc', 'stablecoin', 0.2],
  // 行业板块
  ['semiconductor', 'military', 0.4],
  ['consumer', 'pharma', 0.3],
  ['auto', 'newenergy', 0.5],
  ['auto', 'lithium', 0.4],
];

/** 工厂函数：每次返回全新的图状态，避免重置/场景加载时共享引用被污染 */
export function createDefaultGraph(): GraphState {
  const nodes: Record<string, MarketNode> = {};
  for (const [id, name, category, region] of NODE_SEEDS) {
    const description = NODE_DESCRIPTIONS[id];
    nodes[id] = {
      id, name, category, region, changePercent: 0, isBuiltin: true,
      ...(description ? { description } : {}),
    };
  }

  const edges: MarketEdge[] = EDGE_SEEDS.map(([source, target, weight, triggerDirection], i) => ({
    id: `rule-${String(i + 1).padStart(2, '0')}`,
    source,
    target,
    weight,
    ...(triggerDirection ? { triggerDirection } : {}),
    origin: 'rule',
  }));

  return { nodes, edges };
}

/** 默认内置节点数量（用于验收自检） */
export const BUILTIN_NODE_COUNT = NODE_SEEDS.length;
/** 默认专家规则边数量（用于验收自检） */
export const BUILTIN_EDGE_COUNT = EDGE_SEEDS.length;
