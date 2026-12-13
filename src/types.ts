// ============ 数据模型（对应架构方案第 4 章 + PRD 第 5 章） ============

/** 板块类别 */
export type Category =
  | 'equity'            // 权益市场
  | 'bond'              // 债券与利率
  | 'fx'                // 外汇
  | 'precious_metal'    // 贵金属
  | 'industrial_metal'  // 工业金属/商品
  | 'energy'            // 能源
  | 'policy'            // 政策与宏观
  | 'finance'           // 金融机构
  | 'crypto'            // 加密货币
  | 'sector';           // 行业板块

/** 区域，决定涨跌配色体系：cn=红涨绿跌，intl=蓝涨红跌 */
export type Region = 'cn' | 'intl';

/** 市场板块节点 */
export interface MarketNode {
  id: string;            // 唯一标识，如 'gold'
  name: string;          // 显示名，如 '黄金'
  category: Category;
  region: Region;
  changePercent: number; // 涨跌幅（%），状态值
  isBuiltin: boolean;    // 是否系统内置（内置不可删除，可隐藏）
  hidden?: boolean;      // 是否隐藏（内置节点可隐藏）
  description?: string;  // 板块释义（是什么 + 关键驱动），供面板「?」按钮展示
}

/** 关联来源 */
export type EdgeSource = 'rule' | 'data' | 'user' | 'ai';

/** 触发方向限定 */
export type TriggerDirection = 'up' | 'down' | 'any';

/**
 * 市场关联边。
 * 注意：架构方案原文中 source 字段重复定义（既是触发节点 id 又是关联来源）。
 * 此处将「关联来源」正名为 origin，source 保留为触发因子节点 id。
 */
export interface MarketEdge {
  id: string;
  source: string;                 // 触发因子节点 id
  target: string;                 // 被影响节点 id
  weight: number;                 // 最终生效权重 -1~1（引擎读取值，V3 按模式写入解析结果）
  weightRule?: number;            // V3：专家规则权重（缺省时取 weight）
  weightData?: number;            // V3：历史相关性权重（缺省时取 0）
  triggerDirection?: TriggerDirection; // 触发方向限定（可选）
  origin: EdgeSource;             // 关联来源（rule/data/user/ai/data）
}

/** V3：权重来源模式 */
export type WeightMode = 'rule' | 'data' | 'mixed';

/** 图状态 */
export interface GraphState {
  nodes: Record<string, MarketNode>;
  edges: MarketEdge[];
}

/** 传导配置 */
export interface PropagationConfig {
  decay: number;         // 传导衰减 α，默认 0.8
  maxDepth: number;      // 最大传导深度，默认 3
  maxIterations: number; // 防环路最大迭代，默认 10
}

/** 溯源链中的一跳 */
export interface TraceStep {
  nodeId: string;        // 节点
  parentId: string | null; // 上游节点（根节点为 null）
  edgeId: string | null;   // 经由的边
  contribution: number;    // 该路径贡献的增量
  depth: number;           // 传导深度
}

/** 传导结果：增量 + 溯源链 */
export interface PropagationResult {
  deltas: Record<string, number>;
  traces: Record<string, TraceStep[]>;
}

/** 场景快照 */
export interface Scenario {
  name: string;
  savedAt: number;
  graph: GraphState;
}

/** 数据源运行模式 */
export type DataSourceMode = 'random' | 'scenario' | 'realtime';

/** 行情源健康状态（V3） */
export type QuoteSourceStatus = 'connected' | 'degraded' | 'disconnected';

/** 行情源健康信息（V3） */
export interface SourceHealthInfo {
  id: string;
  status: QuoteSourceStatus;
  lastOkAt: number | null;
  lastError: string | null;
  consecutiveFailures: number;
}

/** 数据源接口（可拔插） */
export interface DataSource {
  id: string;
  name: string;
  getQuotes(): Promise<Record<string, number>>;
  subscribe(cb: (quotes: Record<string, number>) => void): () => void;
  getStatus(): 'connected' | 'disconnected';
  setMode?(mode: DataSourceMode): void;
}
