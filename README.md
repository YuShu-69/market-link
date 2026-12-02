# MarketLink 汇脉 · 市场关联脑图 V2（AI 分析 + 正式后端）

依据《V1技术架构方案》《V2技术架构方案》《V2开发任务清单》《市场关联脑图工具-PRD需求文档 v1.3》实现。V1 为纯前端 MVP（2D/3D 关联脑图沙盘），V2 在其上新增 **AI 新闻分析 + 正式后端**。

> V1 完整源码备份见资料库「MarketLink汇脉-V1完整源码备份.zip」。

## 运行

```bash
cd market-link
pnpm install

# V2 需要同时跑后端 + 前端：
pnpm server     # 后端 http://localhost:3001（另开一个终端）
pnpm dev        # 前端 http://localhost:5173（Vite 自动把 /api 代理到后端）

# 一键同时启动前后端：
pnpm dev:all

# 校验 / 构建：
pnpm exec tsc --noEmit   # 前端类型检查
pnpm typecheck:server    # 后端类型检查
pnpm test                # 全部单元测试（48 项）
pnpm build               # 前端生产构建，产物在 dist/
```

> **LLM 配置**：复制 `.env.example` 为 `.env`，填入 `LLM_API_KEY`。不填则自动用 MockProvider（可完整走通流程，供开发测试）。详见下方「V2 · AI 分析」章节。

## 已实现功能（T1–T14）

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T1 | React18 + TS + Vite 脚手架 | `package.json` `vite.config.ts` |
| T2 | 数据模型（修正 source 重复为 origin） | `src/types.ts` |
| T3 | 59 个内置节点（覆盖 10 类）+ 68 条专家规则边 | `src/config/defaultGraph.ts` |
| T4 | 联动引擎：BFS/衰减/深度上限/环路保护/多父叠加/方向限定 + 溯源链 | `src/engine/propagate.ts` |
| T5 | 红涨绿跌 / 蓝涨红跌双配色 + 幅度插值 + 箭头双重编码 | `src/engine/color.ts` |
| T6 | 可拔插数据源 + 模拟数据源（随机游走/3 个预设场景） | `src/datasource/` |
| T7 | Zustand store + 快照栈撤销/重做（50 步）+ 重置 | `src/store/graphStore.ts` |
| T8 | Cytoscape 画布 + 增量更新 + 缩放/平移/拖拽/选中 | `src/components/GraphCanvas.tsx` |
| T9 | 节点调控面板（滑块 + 精确输入 + 快捷档） | `src/components/NodePanel.tsx` |
| T10 | 工具栏（搜索/类别筛选/模式切换/撤销重做/重置/场景/参数） | `src/components/Toolbar.tsx` |
| T11 | 场景保存/加载/删除（localStorage） | `src/store/graphStore.ts` |
| T12 | 图例 + 免责声明常驻 | `src/components/Legend.tsx` |
| T13 | 联动边高亮 + 溯源链展示 | `GraphCanvas.tsx` + `NodePanel.tsx` |
| T14 | 联调测试与浏览器验收 | 17 项单测 + 端到端浏览器实测 |

## ✦ 3D 星系视图（双模式切换）

工具栏「◈ 2D 平面 / ✦ 3D 星系」一键切换，两种视图共享同一份联动/溯源数据，默认进入 3D。

| 特性 | 说明 |
|---|---|
| 发光球体节点 | 每个板块是 3D 球体，按类别着色，`emissive` + 光晕 sprite 做隐约呼吸闪烁 |
| 类别星团布局 | 10 类分布在球面上形成星团，类内节点确定性散布，连线成网，间距宽松 |
| 3D 调控 | 空白处拖拽旋转、滚轮缩放、右键平移、自动缓慢自转 |
| 单球拖拽 | 左键按住球体可直接拖动其空间位置，连线实时跟随，松手后位置持久化 |
| 智能标签 | 默认每个球显示板块名称；选中/传导高亮/搜索命中时才展开涨跌幅，避免重叠 |
| 搜索增强 | 工具栏搜索按钮 + 回车提交（提交式搜索）；3D 下命中球体自动精准聚焦（相机飞到球体前方并锁定、暂停自转、选中展开标签），清空搜索恢复自转 |
| 板块释义 | 选中节点后，名字后带「?」按钮，点击展开释义卡（是什么 + 关键驱动），2D/3D 通用；59 个内置板块全部撰写专业释义，切换节点自动收起 |
| 传导可视化 | 激活边变橙 + 流动光点沿边运动，受影响节点光晕转橙并增强发光 |
| 降级保护 | WebGL 不可用时自动回退 2D，不会白屏 |

实现：`src/components/GraphCanvas3D.tsx`（Three.js + OrbitControls + Raycaster），`viewMode` 存于 store。

## ✦ V2 · AI 新闻分析 + 正式后端

### 已实现任务（V2-T1 ~ T11）
| 任务 | 内容 | 实现位置 |
|---|---|---|
| T1 | 后端脚手架（Hono + Drizzle + Node 内置 SQLite）、4 张表、健康检查 | `server/` |
| T2 | 可插拔 LLM 层（DeepSeek 默认 + Mock 兜底）、结构化提示词 + 枚举校验 | `server/llm/` |
| T3 | `POST /api/analyze`（文本/URL）、URL 正文抓取、`/api/ocr` 预留 | `server/routes/analyze.ts` |
| T4 | AI 输入面板（文本/URL 切换、加载态、OCR 占位） | `src/components/AIInputPanel.tsx` |
| T5 | 结果预览与逐条修正（方向/强度可调、可忽略） | `src/components/AIResultPanel.tsx` |
| T6 | 自动补节点 + 关联推断（别名表/精确/包含/部分匹配，`origin='ai'`） | `src/engine/autoNode.ts` |
| T7 | 应用到脑图（方向×强度→涨跌幅，复用联动入口，一次撤销） | `src/engine/applyAnalysis.ts` + `graphStore.applyAIImpacts` |
| T8 | 后端持久化 + 回撤/清除 + 前端「AI 数据」管理面板 | `server/routes/graph.ts` + `AIDataManager.tsx` |
| T9 | 分析日志（输入/原始输出/修正/应用结果），云端留存 | `server/routes/logs.ts` |
| T10 | 功能开关 + 用户体系数据模型预留 | `server/routes/features.ts` + `schema.ts` |
| T11 | 联调验收：48 项单测 + 浏览器端到端实测 | `src/test/` + `server/**/*.test.ts` |

### AI 数据流
输入新闻（文本/URL）→ `POST /api/analyze` → LLM（DeepSeek/Mock）结构化输出 `{summary, impacts[], newNodes[]}` → 前端预览逐条修正 → `applyAnalysis`：匹配/补节点 + 补边（`origin='ai'`）→ 方向×强度→涨跌幅（弱 0.5% / 中 2% / 强 5%）→ 复用 `propagate` 触发 2D/3D 联动 → 变更记录 + 日志写入后端（跨会话可回撤/清除）。

### LLM 模型（可插拔，环境变量切换）
| 变量 | 说明 | 默认 |
|---|---|---|
| `LLM_PROVIDER` | `deepseek` / `openai` / `qwen` / `mock` | `deepseek` |
| `LLM_API_KEY` | API Key（**不填自动回退 Mock**） | 空 |
| `LLM_MODEL` | 模型名 | `deepseek-chat` |
| `LLM_BASE_URL` | OpenAI 兼容基址 | `https://api.deepseek.com/v1` |

> 默认 DeepSeek：中文金融文本强、国内可直连、OpenAI 兼容协议。**生产部署务必用环境变量注入 Key，勿写入源码或提交 `.env`**（已在 `.gitignore` 排除）。

### 后端 API
| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/health` | 健康检查（含当前 provider） |
| POST | `/api/analyze` | AI 分析（`{type:'text'|'url', content}`） |
| POST/GET | `/api/graph/custom` | 保存/拉取 AI 变更记录 |
| POST | `/api/graph/custom/rollback` | 回撤到某记录之前 |
| DELETE | `/api/graph/custom/:id` | 清除单条 / 清空全部 |
| POST/GET | `/api/analysis/logs` | 分析日志上报/查询 |
| POST | `/api/ocr` | 图片 OCR（V2 预留，返回"暂未开放"） |
| GET | `/api/features`、`/api/me` | 功能开关 / 用户占位（V4 落地） |

### 数据库
开发用 SQLite（Node 22 内置 `node:sqlite`，经 Drizzle `sqlite-proxy` 桥接，零原生编译依赖），文件默认 `server/data/market-link.db`。表：`graph_changes`（变更记录）、`analysis_logs`（日志）、`features`（功能开关）、`users`（用户占位）。生产切 PostgreSQL 只需替换 `server/db/client.ts` 的 driver，schema 基本复用。

### 与 V1 的关键差异
- 不再是纯静态 SPA：V2 需要后端进程常驻（LLM 代理 + 持久化）。前端构建产物 `dist/` 仍可静态托管，但需配置 `VITE_API_BASE` 指向后端。
- 数据库以 V1 实际实现为准（`origin='ai'`、`description` 可选、`viewMode` 2D/3D 通用），未回退任何 V1 数据模型修正。
- OCR 首期仅预留接口，实现见 V2.1；用户体系/功能开关/看板等产品化内容见《产品化阶段规划（V4）》，本阶段仅预留数据模型，不开发。

## 架构

```
可视化层 GraphCanvas ──读取状态/派发动作──> 状态层 graphStore(Zustand)
                                              │         │
                                    联动引擎 propagate  数据源 DataSource(可拔插)
                                              │         │
                                             数据层 types + defaultGraph
```

## 关键设计决策

1. **`MarketEdge.source` 重复问题**：架构文档原文中 `source` 同时用作"触发节点 id"和"关联来源"，二者冲突。本实现将"关联来源"正名为 `origin`，`source` 保留为触发节点 id，确保传导引擎与 UI 能正确区分（这是唯一一处对文档数据模型的修正）。
2. **孤立节点补全**：PRD 5.2 的 16 条规则外，补充了 52 条符合金融常识的关联边，把 59 个板块全部接入关联网络，避免大量孤立节点破坏脑图结构与布局。
3. **模拟模式不入撤销栈**：数据源定时推送属于行情刷新而非用户编辑操作，直接覆盖涨跌幅，不污染撤销/重做历史。
4. **配色双体系**：国内（cn）红涨绿跌、国际（intl）蓝涨红跌，区域标注在每个节点上，5% 幅度封顶插值，并用 ↑/↓ 箭头做色弱友好双重编码。

## 给接手开发者的提示（AI / 人工）

### 文件地图与职责
| 文件 | 职责 / 何时改这里 |
|---|---|
| `src/types.ts` | 核心数据模型 `MarketNode` / `MarketEdge` / `GraphState`。加字段改这里 |
| `src/config/defaultGraph.ts` | 内置节点种子 `NODE_SEEDS` + 规则边种子 `EDGE_SEEDS`。**增删板块、改专家规则改这里** |
| `src/config/categories.ts` | 类别元数据（颜色/图标）、传导默认参数 `DEFAULT_PROPAGATION` |
| `src/config/descriptions.ts` | 59 条板块释义（是什么 + 关键驱动）。**改释义文案改这里** |
| `src/engine/propagate.ts` | 传导算法（BFS / 衰减 / 深度上限 / 环路保护 / 多父叠加 / 方向限定 / 溯源链） |
| `src/engine/color.ts` | 红涨绿跌 / 蓝涨红跌双配色、幅度插值、↑↓ 箭头编码 |
| `src/datasource/` | 可拔插数据源接口 + 模拟实现（随机游走 / 预设场景） |
| `src/store/graphStore.ts` | 全局状态、联动触发、撤销/重做快照栈（50 步）、场景持久化、`viewMode` |
| `src/components/GraphCanvas.tsx` | 2D 画布（Cytoscape.js） |
| `src/components/GraphCanvas3D.tsx` | 3D 画布（Three.js + OrbitControls + Raycaster，最大文件约 684 行） |
| `src/components/NodePanel.tsx` | 右侧调控面板 + 释义卡（2D/3D 共用） |
| `src/components/Toolbar.tsx` | 顶部工具栏（搜索/筛选/模式/场景/参数/AI 数据入口） |
| `src/ai/types.ts` | AI 前后端共享类型（`AIAnalysisResult` 等）与强度映射 |
| `src/ai/client.ts` | 前端调用后端 API 的客户端（`VITE_API_BASE` 配置） |
| `src/store/aiStore.ts` | AI 分析状态（输入/加载/结果/逐条修正/数据管理） |
| `src/components/AIInputPanel.tsx` | AI 输入面板（画布右下浮动） |
| `src/components/AIResultPanel.tsx` | 结果预览与逐条修正面板 |
| `src/components/AIDataManager.tsx` | AI 变更记录/日志管理弹窗 |
| `src/engine/autoNode.ts` | 实体匹配（别名表）+ 自动补节点/补边 + 启发式分类 |
| `src/engine/applyAnalysis.ts` | 分析应用到脑图 + 联动 + 后端持久化编排 |
| `server/index.ts` | 后端入口（Hono + @hono/node-server） |
| `server/routes/` | analyze / graph / logs / features(OCR/me) 路由 |
| `server/llm/` | LLM 可插拔层（providers / prompt / 校验） |
| `server/db/` | Drizzle schema + node:sqlite 客户端 + 建表 |
| `src/test/` + `server/**/*.test.ts` | 48 项 Vitest 单测（传导/配色/数据源/AI/LLM/DB） |

### 常见改动速查
| 要做什么 | 改哪里 |
|---|---|
| 新增/删除内置板块、调整关联规则 | `config/defaultGraph.ts` 的 `NODE_SEEDS` / `EDGE_SEEDS` |
| 修改某板块的解释文字 | `config/descriptions.ts` |
| 调整配色方案 | `engine/color.ts` + `config/categories.ts` 的类别色 |
| 调整传导强度/深度/衰减 | `config/categories.ts` 的 `DEFAULT_PROPAGATION` |
| 调整 3D 星团疏密/闪烁/相机 | `components/GraphCanvas3D.tsx` 的 `computeLayout` / animate / `camera.position` |
| 增删 AI 实体别名映射 | `engine/autoNode.ts` 的 `ALIAS_TO_NODE` |
| 改强度→涨跌幅映射 | `src/ai/types.ts` 的 `MAGNITUDE_TO_PERCENT` |
| 改 AI 提示词/输出约束 | `server/llm/prompt.ts` 的 `SYSTEM_PROMPT` / `validateAnalysisResult` |
| 增删后端接口/表 | `server/routes/` / `server/db/schema.ts`（+ `client.ts` 建表 DDL） |
| 改面板/按钮样式 | `styles.css` |

### 约定与注意事项
- `MarketEdge.source` = 触发节点 id，`origin` = 关联来源（rule/data/user/ai）；**不要改回 source 重复定义**（见关键决策 1）。
- `MarketNode.description` 是**可选**字段；读取统一用 `getNodeDescription(id, node.description)` 兜底，兼容旧场景数据。
- `viewMode` 默认 `'3d'`；WebGL 创建失败时 `GraphCanvas3D` 自动 `setViewMode('2d')` 降级，勿移除该保护。
- 场景存于 localStorage，key 为 `market-link:scenarios`。
- 搜索为**提交式**（`submitSearch` 自增 `searchNonce` 触发 3D 重新聚焦），非实时输入。
- **V2 后端**：Node 22 用内置 `node:sqlite`（实验特性，会有警告但正常）；drizzle 经 `sqlite-proxy` 桥接，其 rows 必须是「值数组」而非对象数组（见 `server/db/client.ts` 的 `rowValues`）。
- **AI 补边** `origin` 必须为 `'ai'`；新节点 `isBuiltin=false` 且带 `description`；应用走 `graphStore.applyAIImpacts` 整批一次撤销，勿拆成多次 setNodeChange。
- **无 LLM_API_KEY 时自动用 MockProvider**——这是设计行为，不要误判为故障；真实上线前在 `.env` 配 Key（已 gitignore）。
- 后端 ORM 抽象保留：未来切 PostgreSQL 只需改 `server/db/client.ts` 的 driver，schema 基本复用。

### 验证（本环境）
```bash
pnpm exec tsc --noEmit && pnpm typecheck:server && pnpm test && pnpm build
# 端到端实测需同时启动后端 + 前端（pnpm dev:all 或分别 pnpm server / pnpm dev）
# 3D 浏览器实测（本环境需 xvfb + mesa 软件渲染）：
LIBGL_ALWAYS_SOFTWARE=1 GALLIUM_DRIVER=llvmpipe xvfb-run -a -s "-screen 0 1600x950x24" node <e2e脚本>
```

### 发布说明
- V1 是纯静态 SPA，曾发布到 `https://af9383bc42427aac2.app.workbuddy.host/?sharecode=FNL75ELUJO`（sharecode 为访问凭据）。
- **V2 含后端，纯静态托管只能提供前端壳**；完整 V2 需部署后端进程（云服务器，配 `VITE_API_BASE` + `LLM_API_KEY`）。生产化部署见《产品化阶段规划（V4）》，本阶段在开发云端联调。

## 后续阶段（文档规划，非本次范围）

- V2.1：图片 OCR（`/api/ocr` 接口已预留）
- V3：真实行情数据源 + 历史相关性矩阵动态权重
- V4（产品化）：用户注册/分级、数据看板、功能开关分级生效、云服务器部署 + HTTPS（其中会员分级/看板指标/服务器规格与备案为运营决策，非开发任务）

免责声明：本工具为金融认知与情景推演沙盘，不构成任何投资建议。
