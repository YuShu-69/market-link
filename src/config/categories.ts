import type { Category, Region } from '../types';

/** 类别展示配置（用于分组、图例、节点边框着色） */
export interface CategoryMeta {
  key: Category;
  label: string;
  color: string;
  icon: string;
}

export const CATEGORY_META: CategoryMeta[] = [
  { key: 'equity',           label: '权益市场',     color: '#5b8ff9', icon: '📈' },
  { key: 'bond',             label: '债券与利率',   color: '#61ddaa', icon: '📊' },
  { key: 'fx',               label: '外汇',         color: '#65789b', icon: '💱' },
  { key: 'precious_metal',   label: '贵金属',       color: '#f6bd16', icon: '🥇' },
  { key: 'industrial_metal', label: '工业金属/商品', color: '#7262fd', icon: '⛏️' },
  { key: 'energy',           label: '能源',         color: '#f08bb4', icon: '🛢️' },
  { key: 'policy',           label: '政策与宏观',   color: '#ff9d4d', icon: '🏛️' },
  { key: 'finance',          label: '金融机构',     color: '#4dc4ff', icon: '🏦' },
  { key: 'crypto',           label: '加密货币',     color: '#9661bc', icon: '₿' },
  { key: 'sector',           label: '行业板块',     color: '#ff6b6b', icon: '🏭' },
];

export const CATEGORY_MAP: Record<Category, CategoryMeta> = CATEGORY_META.reduce(
  (acc, m) => { acc[m.key] = m; return acc; },
  {} as Record<Category, CategoryMeta>,
);

/** 配色体系说明 */
export const REGION_LABEL: Record<Region, string> = {
  cn: '红涨绿跌（国内）',
  intl: '蓝涨红跌（国际）',
};

/** 传导默认配置 */
export const DEFAULT_PROPAGATION = {
  decay: 0.8,
  maxDepth: 3,
  maxIterations: 10,
};
