# MarketLink 汇脉 · 市场关联脑图 V1（MVP）

依据《V1技术架构方案》《V1开发任务清单》《市场关联脑图工具-PRD需求文档 v1.2》实现的纯前端单页应用。

> 完整源码备份（含本文档与验收截图）：见资料库中本项目的同名 zip 文件「MarketLink汇脉-V1完整源码备份.zip」。

## 运行

```bash
cd market-link
pnpm install
pnpm dev        # 开发服务器 http://localhost:5173
pnpm build      # 生产构建，产物在 dist/（纯静态，任意静态托管可部署）
pnpm test       # 运行 17 项单元测试
```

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
| `src/components/Toolbar.tsx` | 顶部工具栏（搜索/筛选/模式/场景/参数） |
| `src/test/` | 17 项 Vitest 单测（传导 / 配色 / 数据源） |

### 常见改动速查
| 要做什么 | 改哪里 |
|---|---|
| 新增/删除内置板块、调整关联规则 | `config/defaultGraph.ts` 的 `NODE_SEEDS` / `EDGE_SEEDS` |
| 修改某板块的解释文字 | `config/descriptions.ts` |
| 调整配色方案 | `engine/color.ts` + `config/categories.ts` 的类别色 |
| 调整传导强度/深度/衰减 | `config/categories.ts` 的 `DEFAULT_PROPAGATION` |
| 调整 3D 星团疏密/闪烁/相机 | `components/GraphCanvas3D.tsx` 的 `computeLayout` / animate / `camera.position` |
| 改面板/按钮样式 | `styles.css` |

### 约定与注意事项
- `MarketEdge.source` = 触发节点 id，`origin` = 关联来源（rule/data/user/ai）；**不要改回 source 重复定义**（见关键决策 1）。
- `MarketNode.description` 是**可选**字段；读取统一用 `getNodeDescription(id, node.description)` 兜底，兼容旧场景数据。
- `viewMode` 默认 `'3d'`；WebGL 创建失败时 `GraphCanvas3D` 自动 `setViewMode('2d')` 降级，勿移除该保护。
- 场景存于 localStorage，key 为 `market-link:scenarios`。
- 搜索为**提交式**（`submitSearch` 自增 `searchNonce` 触发 3D 重新聚焦），非实时输入。

### 验证与发布（本环境）
```bash
pnpm exec tsc --noEmit && pnpm test && pnpm build
# 发布静态产物（本 WorkBuddy 环境）
node /root/.codebuddy/skills/sites/scripts/publish.js --dir dist --language static
# 发布后校验线上 JS 哈希与 dist/assets/index-*.js 一致
```
线上地址：`https://af9383bc42427aac2.app.workbuddy.host/?sharecode=FNL75ELUJO`（sharecode 为访问凭据，需完整保留）

## V1 范围之外（文档规划）

- V2：AI 新闻分析 + 自动补节点（需轻量后端代理 LLM）
- V3：真实行情数据源 + 历史相关性矩阵动态权重
- V4：多场景管理、导出分享、移动端适配

免责声明：本工具为金融认知与情景推演沙盘，不构成任何投资建议。
