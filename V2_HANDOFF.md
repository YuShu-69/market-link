# MarketLink 汇脉 · V2 阶段工作对齐交接文档

> 文档用途：供接手 AI / 开发者对齐 V2 **实际交付状态**，作为 V3 阶段排期的输入依据。
> 边界声明：本文档只界定「已完成什么、范围边界在哪、坑在哪」。**V3 任务拆解由接手方负责，不在本文范围内**。
> 对齐日期：2026-12-03　｜　项目根目录：`/workspace/market-link`

---

## 1. 阶段定位与范围边界

| 阶段 | 状态 | 内容 |
|---|---|---|
| V1（MVP） | ✅ 已完成 | 纯前端 2D/3D 关联脑图沙盘：59 内置节点、专家规则边、联动传导+溯源、红涨绿跌/蓝涨红跌配色、撤销重做、场景保存、模拟数据源、3D 星系视图、板块释义 |
| **V2（本次）** | ✅ **已完成并上线** | **AI 新闻分析 + 正式后端**（详见第 2 节） |
| V2.1 | ⬜ 未做 | 图片 OCR（`/api/ocr` 接口与前端占位已预留） |
| **V3（下一阶段）** | ⬜ 待排期 | **真实行情数据源接入 + 历史相关性矩阵动态权重 + 混合层（规则/数据加权融合可切换）** |
| V4（产品化） | ⬜ 未做 | 用户注册/分级、数据看板、功能开关分级生效、云服务器部署 + HTTPS |

**⚠️ 已裁定的范围矛盾**：PRD 技术栈表曾把「历史相关性矩阵动态权重」标为 V2，但路线图把它与「真实行情接入」一起标为 V3。**以路线图为准，该项归 V3**（用户已确认）。V2 阶段未实现相关性矩阵。

---

## 2. V2 完成状态总览

### 2.1 原任务清单 V2-T1 ~ T11（全部完成）

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T1 | 后端脚手架（Hono + Drizzle + Node 内置 SQLite）、4 张表、健康检查 | `server/` |
| T2 | 可插拔 LLM 层（DeepSeek 默认 + Mock 兜底）、结构化提示词 + 枚举校验 | `server/llm/` |
| T3 | `POST /api/analyze`（文本/URL）、URL 正文抓取、`/api/ocr` 预留 | `server/routes/analyze.ts` |
| T4 | AI 输入面板（文本/URL 切换、加载态、OCR 占位） | `src/components/AIInputPanel.tsx` |
| T5 | 结果预览与逐条修正（方向/强度可调、可忽略） | `src/components/AIResultPanel.tsx` |
| T6 | 自动补节点 + 关联推断（别名匹配，`origin='ai'`） | `src/engine/autoNode.ts` |
| T7 | 应用到脑图（方向×强度→涨跌幅，复用联动，一次撤销） | `src/engine/applyAnalysis.ts` |
| T8 | 后端持久化 + 回撤/清除 + 前端「AI 数据」管理面板 | `server/routes/graph.ts` + `AIDataManager.tsx` |
| T9 | 分析日志（输入/原始输出/修正/应用结果）云端留存 | `server/routes/logs.ts` |
| T10 | 功能开关 + 用户体系数据模型预留 | `server/routes/features.ts` + `schema.ts` |
| T11 | 联调验收：真实 DeepSeek 端到端 + 单测 | `src/test/` + `server/**/*.test.ts` |

### 2.2 实测驱动的增量（原清单外，全部已上线）

| 增量 | 说明 |
|---|---|
| 新增板块可单独勾选 | 建议新增板块改为复选框，可单选/多选；与现有板块相似者标黄提示；未勾选者的同名 impact 一并排除，避免重复建点 |
| 变更复演 | 数据管理每条记录新增「复演」按钮，把历史变更的新增节点/边/涨跌幅重新落图，解决刷新后新增板块消失；幂等、可撤销 |
| 变更详情完整展示 | 点击记录展开：完整总结、全部影响板块、建议新增、实际新增节点/边、涨跌幅修改明细 |
| 键盘操控脑图 | `↑↓←→`/`WASD` 切换节点、`+/-` 调涨跌、`Esc` 取消、`?` 帮助浮层；自动避开输入框 |
| 画布缩放快捷键 | `]` 放大 / `[` 缩小 / `0` 或 `F` 重置；2D 锚点缩放、3D 相机距离平滑过渡，均做边界钳制 |
| 图例可收起 | 左下角图例加「▾ 收起 / ☰ 图例」切换，避免遮挡 |
| 点击节点卡死修复 | 根因：溯源链递归无防环，AI 新增边按 `relatesTo` 两两推断易成环（A↔B）→ 栈溢出 → 页面变黑；提取纯函数加 `visited` 防环 + 深度上限 8 |
| WebGL2 降级提示 | 浏览器无法创建 WebGL2 时自动切回 2D 并弹出友好提示，不再静默降级 |

---

## 3. 技术栈与架构

- **前端**：React 18 + TypeScript + Vite + Zustand + Cytoscape.js（2D）+ Three.js（3D）
- **后端**：Hono + `@hono/node-server` + Node 22 内置 `node:sqlite` + Drizzle（`sqlite-proxy` 桥接）
- **LLM**：可插拔 Provider 抽象——`deepseek`（默认）/ `openai` / `qwen` / `mock`（无 Key 自动兜底）
- **部署**：**单端口全栈**——同一 Hono 进程托管前端 `dist/`（含 SPA 回退）+ `/api`，天然同源无跨域

```
浏览器 ──> Hono 单端口 ──┬── /api/*  ──> routes ──> Drizzle ──> SQLite
                        └── /*      ──> dist/ 静态产物 + SPA 回退

前端 API 默认走同源 /api（VITE_API_BASE 留空）；dev 时 Vite 代理 /api -> localhost:3001
```

---

## 4. 数据模型与关键约定（接手必读，勿踩坑）

1. **`MarketEdge.source` = 触发节点 id；`origin` = 边来源（`rule|data|user|ai`）**。架构文档原文里 `source` 被重复定义，本实现已正名——**不要改回 `source` 重复定义**。
2. **`MarketNode.description` 是可选字段**；读取统一走 `getNodeDescription(id, node.description)` 兜底，兼容旧场景数据。
3. **`viewMode` 默认 `'3d'`**；WebGL 创建失败时 `GraphCanvas3D` 自动 `setViewMode('2d')` 降级并回调提示，**勿移除该保护**。
4. **场景**存 localStorage，key 为 `market-link:scenarios`。
5. **搜索是提交式**：`submitSearch` 自增 `searchNonce` 触发 3D 重新聚焦，非实时输入。
6. **缩放指令走独立通道**：`graphStore.zoomCommand { delta, nonce }`，nonce 自增保证重复按键也触发；2D/3D 画布各自监听执行。
7. **AI 补边** `origin` 必须为 `'ai'`；新节点 `isBuiltin=false` 且带 `description`；应用走 `graphStore.applyAIImpacts` 整批一次撤销，勿拆成多次 `setNodeChange`。
8. **强度→涨跌幅映射**：`weak 0.5% / medium 2% / strong 5%`，方向符号由 `directionSign` 决定（`src/ai/types.ts` 的 `MAGNITUDE_TO_PERCENT`）。
9. **sqlite-proxy 的 rows 必须是「值数组」而非对象数组**（见 `server/db/client.ts` 的 `rowValues`），否则 Drizzle 字段读不到。
10. **无 `LLM_API_KEY` 时自动用 MockProvider**——这是设计行为，不要误判为故障。
11. **后端 ORM 抽象保留**：未来切 PostgreSQL 只改 `server/db/client.ts` 的 driver，schema 基本复用。

---

## 5. 后端 API 清单

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/health` | 健康检查（含当前 provider） |
| POST | `/api/analyze` | AI 分析（`{type:'text'|'url', content}`） |
| POST/GET | `/api/graph/custom` | 保存/拉取 AI 变更记录 |
| POST | `/api/graph/custom/rollback` | 回撤到某记录之前 |
| DELETE | `/api/graph/custom/:id` | 清除单条 / 清空全部 |
| POST/GET | `/api/analysis/logs` | 分析日志上报/查询（`/api/logs` 为别名） |
| POST | `/api/ocr` | 图片 OCR（V2 预留，返回「暂未开放」） |
| GET | `/api/features`、`/api/me` | 功能开关 / 用户占位（V4 落地） |

---

## 6. 文件地图与职责

| 文件 | 职责 / 何时改这里 |
|---|---|
| `src/types.ts` | 核心数据模型。加字段改这里 |
| `src/config/defaultGraph.ts` | 内置节点种子 + 规则边种子。**增删板块、改专家规则改这里** |
| `src/config/descriptions.ts` | 59 条板块释义文案 |
| `src/config/categories.ts` | 类别元数据 + 传导默认参数 `DEFAULT_PROPAGATION` |
| `src/engine/propagate.ts` | 传导算法（BFS/衰减/深度上限/环路保护/多父叠加/方向限定/溯源链）——**V3 动态权重重点改动点** |
| `src/engine/trace.ts` | 溯源链展开纯函数（含防环） |
| `src/engine/zoom.ts` | 2D/3D 缩放计算纯函数 |
| `src/engine/color.ts` | 双配色 + 幅度插值 + ↑↓ 箭头编码 |
| `src/datasource/` | 可拔插数据源接口 + 模拟实现——**V3 真实行情接入点** |
| `src/store/graphStore.ts` | 全局状态、联动、撤销栈（50 步）、场景、`viewMode`、`replayChange`、`zoomCommand` |
| `src/store/aiStore.ts` | AI 分析状态（输入/结果/逐条修正/`nodeIncluded`/数据管理） |
| `src/components/GraphCanvas.tsx` / `GraphCanvas3D.tsx` | 2D / 3D 画布 |
| `src/components/NodePanel.tsx` | 右侧调控面板 + 释义卡 |
| `src/components/AIDataManager.tsx` | AI 变更记录/日志管理（复演、详情展开） |
| `src/hooks/useKeyboardNav.ts` | 键盘操控 hook |
| `src/components/WebGLNotice.tsx` | WebGL2 降级提示浮层 |
| `server/index.ts` | 后端入口 + 静态托管 + SPA 回退 |
| `server/routes/` | analyze / graph / logs / features(OCR/me) |
| `server/llm/` | LLM 可插拔层（providers / prompt / 校验） |
| `server/db/` | Drizzle schema + node:sqlite 客户端 + 建表 |
| `src/test/` + `server/**/*.test.ts` | 共 68 项单测（12 个测试文件） |

---

## 7. 当前质量门禁与线上状态

| 检查项 | 结果 |
|---|---|
| 前端 TypeScript（`tsc -b`） | 零错误 |
| 后端 TypeScript（`pnpm typecheck:server`） | 零错误 |
| 单元测试 | **68 项全绿 / 12 个测试文件**（V2 主体 48 项 → 现 68 项，含防环、复演、缩放等新增测试） |
| 生产构建（`pnpm build`） | 通过，产物在 `dist/` |
| 真实 DeepSeek 联调 | 通过，provider=deepseek，2~3s 返回完整结构 |
| 线上分享链接 | https://af9383bc42427aac2.app.workbuddy.host/?sharecode=FNL75ELUJO |
| 线上资源 hash | `index-DFucFmoy.js` / `index-GxDl6enK.css`（与本地构建一致） |

> 线上链接末尾 `?sharecode=FNL75ELUJO` 是访问凭据，必须完整保留。首次访问网关下发 Cookie，后续同源 API 自动携带。

---

## 8. 与原文档的出入 / 更新细节（对齐重点）

### A. 文档明确后置、按规划未做（不算欠账）
- **OCR**：`/api/ocr` 仅预留、返回「暂未开放」——符合文档「OCR 后置 V2.1」。
- **用户体系 / 功能开关**：只有数据模型 + `/api/me`、`/api/features` 占位，无鉴权——符合文档「产品化 V4 落地」。
- **数据驱动层 / 相关性矩阵**：本阶段未实现（范围矛盾已裁定归 V3，见第 1 节）。

### B. 超出文档规划的增量（均由实测反馈驱动）
- **发布方式**：文档设想「V2 需独立后端进程 + 静态壳」，实际用 **Hono 单端口托管 `dist/`** 实现同源全栈并直接发布上线。
- **复演、完整详情、新增板块勾选、键盘/缩放、卡死修复、WebGL 提示**均不在 V2-T1~T11 清单内，属体验与稳定性加固。
- **Key 管理**：环境变量注入 `.env`（已 gitignore）+ `server` 脚本加 `--env-file-if-exists=.env`，未硬编码。

### C. 对文档数据模型的唯一修正
- `MarketEdge.source` 重复定义 → 正名为 `origin`（详见第 4 节第 1 条），已贯穿引擎与 UI，接手时勿回退。

---

## 9. 已知限制与风险（交接注意）

1. **WebGL2 兼容性**：Win7 + Intel 老核显（ANGLE 走 D3D9Ex/SM3.0）无法创建 WebGL2，Three.js r187 只支持 WebGL2 故无法开 3D；已加友好提示，**未做 WebGL1 降级**（用户决策：为老机器降级不划算）。微信 PC 端/手机浏览器正常。
2. **无头环境**：本沙箱无头浏览器 WebGL 不可用，3D 自动回退 2D；真机浏览器实测需用 xvfb + mesa llvmpipe。
3. **LLM Key 已明文出现在对话中**：建议到 DeepSeek 控制台轮换，新 Key 只写本地 `.env`，勿贴聊天。
4. **SQLite 是开发用**：生产切 PostgreSQL 需改 `server/db/client.ts` 的 driver。
5. **版本库状态**：git 仅有一个 V1 提交（`253a72b`），**V2 全部改动（36 个文件）尚未提交、未推 GitHub**。备份与提交安排在所有人对齐完成后进行。
6. **AI 变更存后端 SQLite**：刷新后新增节点不自动持久化到前端场景，靠「复演」从变更记录还原——这是当前设计，V3 可考虑改进。

---

## 10. 运行与验证命令

```bash
cd /workspace/market-link
pnpm install

# 本地开发（后端 + 前端代理）
pnpm dev:all          # 或分别：pnpm server / pnpm dev

# 单端口全栈（模拟发布环境，Hono 托管 dist + API）
pnpm build && pnpm start   # 访问 http://localhost:3001

# 质量门禁
pnpm exec tsc --noEmit       # 前端类型检查
pnpm typecheck:server        # 后端类型检查
pnpm test                    # 全部单测（68 项）
pnpm build                   # 生产构建 -> dist/

# LLM 配置：复制 .env.example 为 .env，填 LLM_API_KEY；不填自动用 Mock
```

---

## 11. 给 V3 排期的边界提示（非任务拆解）

以下仅为「V3 会碰到哪些现有代码」的定位提示，**具体任务拆解由接手方负责**：

- **真实行情数据源接入**：入口在 `src/datasource/`（现有 `DataSource` 抽象 + 模拟实现），需在不动脑图/引擎核心逻辑的前提下注册真实实现；注意缓存降频、断连重试、成本稳定性（PRD 要求）。
- **历史相关性矩阵动态权重**：会触及 `src/engine/propagate.ts`（边权重来源）与 `src/config/categories.ts`（默认传播参数），需设计滚动相关系数的计算与权重注入方式。
- **混合层**：规则层与数据层加权融合 + 切换开关，注意与现有 `features` 功能开关表结合。
- **注意**：不要把 V1 已修正的数据模型（`origin`、`description` 可选、`viewMode` 通用）改回去；新增逻辑须保留 2D/3D 双视图一致与撤销栈语义。

---

## 12. 交接确认清单（接手方自查）

- [ ] 已读第 1 节阶段边界，确认 V3 范围（含相关性矩阵归 V3）
- [ ] 已读第 4 节数据模型约定，理解 `origin` / `description` / `zoomCommand` 等
- [ ] 已按第 10 节命令本地跑通并复现 68 项单测全绿
- [ ] 已知第 9 节限制（WebGL2、Key、SQLite、git 未提交）
- [ ] V3 任务拆解自行编排，本文不代替拆解

---

---

## 13. V3 开发进度（2026-12-13 起，持续更新）

> V3 范围：真实行情 + 历史相关性矩阵动态权重 + 混合层（10 任务 T1–T10，4 批次）。文档依据：资料库《V3技术架构方案（最终定稿）》《V3开发任务清单（最终定稿）》、PRD v1.5。

### 已完成：批次 A（真实行情，T1–T3）

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T1 | 行情适配层：新浪（主力）/ CoinGecko / FRED 三 adapter + QuoteService 聚合 | `server/datasource/adapters/`、`server/datasource/QuoteService.ts` |
| T2 | symbolMap + 缓存降频(30s 可配 5/30/60) + 指数退避重试 + 源健康状态 | `server/datasource/symbolMap.ts`、`QuoteService.ts` |
| T3 | 前端实时模式：RealDataSource + Toolbar「● 实时行情(V3)」切换 + 连接状态提示 | `src/datasource/RealDataSource.ts`、`App.tsx`、`Toolbar.tsx` |

**新增 API**：`GET /api/quotes`、`POST /api/quotes/refresh`、`GET /api/quotes/status`、`GET/PUT /api/quotes/config`；`/api/health` 增加 quotes 源状态。

**实测结论**：真实行情接口返回 15 板块真实涨跌幅（新浪为主，与实时数据一致）；缓存命中 0.056s；CoinGecko/FRED 沙箱不可达时正确降级（degraded）不影响新浪；真机浏览器验证实时模式节点显示真实涨跌、状态提示正常。

**环境要点**：沙箱透明代理需 Node 信任代理 CA——`server/datasource/proxyCA.ts` 检测 `/etc/zeroproxy-tls/ca-bundle.pem` 存在时自动设置 `NODE_EXTRA_CA_CERTS`，本地/线上无此文件零影响。node 用 v22（`/root/.nvm/versions/node/v22.22.3/bin`，PATH 里的 v22.13.1 已失效）；pnpm/agent-browser 同在该 bin 目录。

**美债数据源（重要变更）**：原 FRED API 需注册 key，但用户反馈 FRED 网站无法注册/登录；且 FRED 官网 CSV 端点实测响应 13 秒。**已改用美国财政部官方每日收益率 CSV（免 key、免注册、2 秒返回、官方权威）**，解析 `2 Yr`/`10 Yr` 列，保留 adapter id `fred` 与 symbol（DGS2/DGS10）不变。`FRED_API_KEY` 已废弃、不再需要。实测 `/api/quotes` 节点数从 15 增至 17（ust10y/ust2y 真实数据接入）。同时把重试策略从 4 次尝试缩到 2 次，避免不可达源拖慢整体（首次拉取 13s、缓存命中毫秒级）。

### 已完成：批次 B（历史 + 相关性，T4–T5）

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T4 | 历史日线拉取入库（250 交易日）+ `history` 表 + 定时/手动更新 + 查询接口 | `server/datasource/historySource.ts`、`server/db/schema.ts`、`server/engine/historyScheduler.ts` |
| T5 | 60 日滚动 Pearson + 日期对齐 + \|r\|<0.3 过滤 + `correlation` 表 | `server/engine/correlation.ts`（纯函数）、`correlationService.ts` |

**新增 API**：`GET /api/history/stats`、`GET /api/history/:nodeId`、`POST /api/history/refresh?days=250`、`GET /api/weights?window=60`、`POST /api/weights/recompute?window=60&threshold=0.3`。

**实测结论**：3 节点（ashare/csi300/gem）× 250 日 = 750 条历史入库；相关性矩阵算出 3 对（r≈0.98，符合 A 股指数高度相关的常识）；日线查询、矩阵查询正常。定时调度器每日北京时间 15:30 自动刷新+重算（`V3_HISTORY_CRON=0` 可关闭）。

**覆盖限制**：新浪 K 线接口仅支持 A 股指数（ashare/csi300/gem）；港股/美股/期货/外汇/加密无历史源，留空降级——相关性矩阵只基于有真实历史的板块对，不用假数据污染权重。待批次 C 可考虑接入更多历史源扩充覆盖。

### 已完成：批次 C（权重与混合，T6–T8）

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T6 | MarketEdge 加 weightRule/weightData；resolveEdgeWeight 按模式解析（rule=data 缺省0/mixed），propagate 传导逻辑不动 | `src/types.ts`、`src/engine/weight.ts`、`src/store/graphStore.ts` |
| T7 | 三模式切换（规则/数据/混合）+ α=0.6 滑块 + features 加 data_driven/mixed_mode 开关 | `Toolbar.tsx`、`graphStore.setWeightMode/setAlpha`、`.env` features |
| T8 | 数据边样式区分（2D 虚线青色 / 3D 青色）+ 图例「连线权重来源」+「相关性≠因果」提示 | `GraphCanvas.tsx`、`GraphCanvas3D.tsx`、`Legend.tsx` |

**关键设计**：`edge.weight` 仍是引擎读取值；模式切换时用 `applyWeightMode` 重算 weight（视图配置，不入撤销栈）；`injectDataWeights` 把 `/api/weights` 的 r 注入节点对（有边则写 weightData，无边则新建 origin='data' 边）。App 启动自动拉取矩阵注入。

**实测结论**：真机验证三模式切换、α 滑块、图例来源说明、2D 数据边视觉全部正常、零运行时错误；89 项单测全绿（含权重解析 6 项）。

### 已完成：批次 D（收尾，T9–T10）— V3 全部完成

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T9 | 端到端联调：实时行情→数据权重→三模式联动跑通；单测覆盖相关性/权重融合/模式切换/配置 | 全链路，`93 项单测` |
| T10 | `app_config` 表（含 label/description/min/max/default 帮助元数据）+ `GET/PUT /api/admin/config` + 用户级覆盖(localStorage) + 相关性参数改后自动重算 + 后台配置面板 UI | `server/db/schema.ts`、`server/engine/configService.ts`、`server/routes/adminConfig.ts`、`src/config/runtimeConfig.ts`、`src/components/AdminConfigPanel.tsx` |

**新增 API**：`GET/PUT /api/admin/config`、`POST /api/admin/config/:key/reset`、`POST /api/admin/recalc`。

**关键设计**：系统级参数（相关性窗口 60/阈值 0.3/回溯 250）管理员后台改、即时生效，相关性参数变更自动触发历史重拉+矩阵重算；用户级参数（α/刷新频率）前端 localStorage 覆盖不改系统默认；每个参数带帮助文案防误调；V3 基础版无鉴权（V4 接入用户分级）。

**实测结论**：配置读取/更新/范围校验/reset/手动重算/自动重算全部通过；后台面板真机渲染正常、帮助文案与范围清晰、零错误；93 项单测全绿。

### V3 状态：✅ 全部 10 个任务（T1–T10）完成，4 批次全部交付

**待办**：V2.1 OCR（延后，V4 前补）、V4 产品化（用户体系/看板/鉴权/云部署）。

---

*免责声明：本工具为金融认知与情景推演沙盘，不构成任何投资建议。*
