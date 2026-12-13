# MarketLink 汇脉 · V3 开发阶段完整工作交接文档

> 文档用途：供接手 AI / 开发者对齐 V3 **全部实际交付**、开发过程中的增删优化、关键决策与实测细节，作为 V4 / V2.1 的起点依据。
> 阶段：V3（真实行情 + 历史相关性动态权重 + 混合层）—— **全部完成并上线**
> 开发周期：2026-12-13（单日完成 T1–T10 四批次）
> 配套文档：`V2_HANDOFF.md`（V1/V2 交接）、资料库《V3技术架构方案（最终定稿）》《V3开发任务清单（最终定稿）》、PRD v1.5
> 线上：https://af9383bc42427aac2.app.workbuddy.host/?sharecode=FNL75ELUJO （sharecode 为访问凭据，须完整保留）

---

## 1. 阶段总览

### 1.1 V3 目标与交付（全部达成）

| 模块 | 目标 | 状态 |
|---|---|---|
| 真实行情数据源 | 多源接入、实时驱动脑图涨跌 | ✅ |
| 历史相关性矩阵 | 历史行情算相关性，动态生成边权重 | ✅ |
| 混合层 | 规则/数据/混合三模式可切换、参数可配置 | ✅ |

### 1.2 四个批次 / 10 个任务进度

| 批次 | 任务 | 内容 | 状态 |
|---|---|---|---|
| A 行情 | T1 | 行情适配层（新浪/CoinGecko/美债三 adapter + QuoteService） | ✅ |
| A | T2 | symbolMap + 缓存降频 + 指数退避重试 + 源健康 | ✅ |
| A | T3 | 前端实时模式 + 数据源切换 + 连接状态提示 | ✅ |
| B 相关性 | T4 | 历史日线拉取入库 + 定时/手动更新 | ✅ |
| B | T5 | 60 日滚动 Pearson + 阈值过滤 + 相关性表 | ✅ |
| C 权重 | T6 | MarketEdge 加 weightRule/weightData + 按模式解析权重 | ✅ |
| C | T7 | 三模式切换 + α 混合 + features 开关 | ✅ |
| C | T8 | 权重来源可视化（边样式 + 图例 + 风险提示） | ✅ |
| D 收尾 | T9 | 端到端联调 + 单测 | ✅ |
| D | T10 | 参数配置化 + 后台管理 + 防误调 | ✅ |

**最终质量门禁**：前后端 TypeScript 零错误、**93 项 Vitest 单测全绿**（V2 时 68 项 → 新增 25 项）、生产构建通过、真机浏览器 + 公网链接双重验证。

---

## 2. 开发过程：新增文件清单（含职责）

| 文件 | 职责 | 所属任务 |
|---|---|---|
| `server/datasource/types.ts` | Quote / QuoteAdapter / SourceHealth / SymbolMapping 类型 | T1 |
| `server/datasource/symbolMap.ts` | 节点 id ↔ 外部 symbol 映射（按源分组） | T2 |
| `server/datasource/proxyCA.ts` | 沙箱透明代理 CA 自适应（环境适配，非业务逻辑） | T1 |
| `server/datasource/adapters/sina.ts` | 新浪财经 adapter（A股/美股/港股/期货/外汇） | T1 |
| `server/datasource/adapters/coingecko.ts` | CoinGecko adapter（加密，沙箱不可达降级） | T1 |
| `server/datasource/adapters/fred.ts` | 美债 adapter（**已改造为财政部官方 CSV，免 key**） | T1 + 改造 |
| `server/datasource/historySource.ts` | 历史 K 线拉取（新浪，A股 3 指数） | T4 |
| `server/datasource/QuoteService.ts` | 行情聚合服务：缓存/降频/重试/健康状态 | T1/T2 |
| `server/engine/correlation.ts` | Pearson/日期对齐/矩阵计算/权重映射（纯函数） | T5 |
| `server/engine/correlationService.ts` | 历史入库 + 矩阵重算编排 | T4/T5 |
| `server/engine/historyScheduler.ts` | 每日 15:30 定时刷新+重算调度器 | T4 |
| `server/engine/configService.ts` | 参数配置读取/校验/缓存 + 重算触发 | T10 |
| `server/routes/quotes.ts` | /api/quotes 系列路由 | T1/T2 |
| `server/routes/historyWeights.ts` | /api/history 与 /api/weights 路由 | T4/T5 |
| `server/routes/adminConfig.ts` | /api/admin/config 后台配置路由 | T10 |
| `src/datasource/RealDataSource.ts` | 前端实时数据源（实现 V2 DataSource 接口） | T3 |
| `src/engine/weight.ts` | resolveEdgeWeight / applyWeightMode / injectWeightData（纯函数） | T6/T7 |
| `src/config/runtimeConfig.ts` | 前端配置读取 + 用户级 localStorage 覆盖 | T10 |
| `src/components/AdminConfigPanel.tsx` | 后台配置面板 UI（帮助元数据 + 防误调） | T10 |
| 测试：`server/datasource/datasource.test.ts`、`server/engine/correlation.test.ts`、`server/engine/config.test.ts`、`server/engine/historyScheduler.test.ts`、`src/test/weight.test.ts` | 共 25 项新增用例 | 各批次 |

---

## 3. 开发过程：修改文件清单（含改动点）

| 文件 | 改动 |
|---|---|
| `src/types.ts` | MarketEdge 加 `weightRule?/weightData?`；加 `WeightMode`/`SourceHealthInfo` 类型；DataSourceMode 加 `realtime` |
| `src/store/graphStore.ts` | 加 `weightMode`/`alpha`/`weightDataReady` 状态 + `setWeightMode`/`setAlpha`/`injectDataWeights`（模式切换不入撤销栈） |
| `src/App.tsx` | 接 RealDataSource 实时订阅 + quoteStatus + 启动时加载配置/注入权重 + AdminConfigPanel |
| `src/components/Toolbar.tsx` | 加「● 实时行情」下拉 + 连接状态徽标 + 「规则/数据/混合」切换 + α 滑块 + 「⚙ 后台配置」按钮 |
| `src/components/GraphCanvas.tsx` | 边 data 加 origin；新增 `edge[origin="data"]` 虚线样式 |
| `src/components/GraphCanvas3D.tsx` | EdgeObj 加 origin + `edgeBaseColor` 函数（数据边青色） |
| `src/components/Legend.tsx` | 加「连线权重来源」图例 +「相关性≠因果」提示 |
| `src/ai/client.ts` | 加 getWeights / getAdminConfig |
| `src/styles.css` | 追加行情状态、α 滑块、权重图例、后台面板样式 |
| `server/db/schema.ts` | 加 `history`/`correlation`/`app_config` 三表 |
| `server/db/client.ts` | 三表 DDL + features 加 `data_driven`/`mixed_mode` + 参数默认配置 INSERT |
| `server/index.ts` | 挂 3 组新路由 + 启动定时调度器 + 注册参数变更重算回调 + health 上报行情源状态 |
| `.env.example` | 加 FRED key 说明（后改为"已废弃"说明） |

---

## 4. 关键决策与变更记录（开发过程中的"增删优化"）

### 4.1 行情源策略（开工前你已确认）
- **决策**：新浪为主 + 其余 adapter 就绪但降级；验收以新浪为主。
- **实测**：新浪覆盖 A股/美股/港股/黄金/原油/汇率，稳定可用；CoinGecko 沙箱不可达（000）；FRED 需 key。
- **结果**：行情接口从 15 个板块节点逐步扩展到 17 个。

### 4.2 FRED key 无法获取 → 改用美国财政部官方 CSV（重要变更）
- **背景**：你反馈 FRED 网站无法注册/登录，无法获取 API key。
- **核查**：FRED 自 2025-11 API v2 起强制 key；官网 CSV 端点虽免 key 但实测响应 **13 秒**。
- **替代**：改用**美国财政部官方每日收益率 CSV**（免 key、免注册、2 秒、官方权威，数据比 FRED 更新一天），解析 `2 Yr`/`10 Yr`。
- **兼容**：保留 adapter id `fred` 与 symbol `DGS2`/`DGS10`，symbolMap/前端零改动；`FRED_API_KEY` 废弃。
- **实测**：美债 10Y/2Y 真实数据接入（节点 15→17，fred 源 connected）。

### 4.3 沙箱代理 CA 问题（环境适配）
- **现象**：Node fetch 直连新浪返回 403，curl 正常——透明代理劫持，Node 不读系统 CA。
- **解决**：`proxyCA.ts` 检测 `/etc/zeroproxy-tls/ca-bundle.pem` 存在时设置 `NODE_EXTRA_CA_CERTS`；本地/线上无此文件零影响。
- **原则**：环境适配代码与业务逻辑分离，不硬编码路径到 adapter。

### 4.4 行情拉取重试优化
- **原策略**：4 次尝试 + 0.5/1/2s 退避 → 不可达源拖慢首次行情 **29 秒**。
- **优化**：缩到 2 次尝试 + 0.5s 退避 → 首次 **13 秒**，缓存命中毫秒级。
- **理由**：对"网络不可达"这类确定性失败，多轮重试无意义；缓存期内不重复拉取。

### 4.5 权重注入设计（不动传导核心）
- **约束**：架构要求 propagate 的 BFS/衰减/深度/环路/溯源逻辑完全不动。
- **方案**：`resolveEdgeWeight` 纯函数按模式解析 `weightRule/weightData`，写入 `edge.weight`（引擎仍只读 weight）；模式切换属视图配置，**不入撤销栈**。
- **数据边**：矩阵中有相关性但无规则边的节点对，新建 `origin='data'` 的边；有规则边则补 `weightData`。

### 4.6 相关性覆盖范围（诚实降级）
- **现实**：新浪 K 线接口仅支持 A 股 3 指数（ashare/csi300/gem）；港股/美股/期货/外汇/加密无 K 线接口。
- **决策**：相关性矩阵只基于有真实历史的板块对（3 对，r≈0.98），**不用假数据污染权重**；其余板块在"数据模式"下无数据权重=0 不传导，属预期降级。
- **实测**：3 对矩阵符合 A 股指数高度相关的金融常识。

### 4.7 参数配置化防误调
- **分层**：系统级（相关性窗口/阈值/回溯）后台改、即时生效、改后自动重拉历史+重算矩阵；用户级（α/刷新频率）localStorage 覆盖、不改系统默认。
- **防误调**：每条参数带 label/description/min/max/default/unit，后台面板直接展示说明与建议范围。
- **鉴权**：V3 基础版无鉴权，V4 接入用户分级。

### 4.8 两次发布偶发失败
- **现象**：首次发布报"服务启动失败"（探测超时，日志空），本地启动正常。
- **处理**：重试发布成功；确认线上资源 hash 与本地一致。

---

## 5. 后端 API 清单（V3 新增）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/quotes` | 实时行情（nodeId→涨跌幅，带缓存） |
| POST | `/api/quotes/refresh` | 强制刷新（跳过缓存） |
| GET | `/api/quotes/status` | 各源健康状态 + 刷新频率 |
| GET/PUT | `/api/quotes/config` | 获取/设置刷新频率（5/30/60s） |
| GET | `/api/history/stats` | 历史数据统计 |
| GET | `/api/history/:nodeId` | 按节点查日线 |
| POST | `/api/history/refresh?days=250` | 拉取历史入库 |
| GET | `/api/weights?window=60` | 相关性矩阵 |
| POST | `/api/weights/recompute` | 重算矩阵 |
| GET/PUT | `/api/admin/config` | 参数配置（含帮助元数据） |
| POST | `/api/admin/config/:key/reset` | 恢复参数默认 |
| POST | `/api/admin/recalc` | 手动重算矩阵 |

`/api/health` 新增 quotes 源状态上报。

---

## 6. 数据模型扩展（V3 新增表/字段）

| 模型 | 变更 |
|---|---|
| `history` 表 | node_id, date, close, fetched_at（UNIQUE(node_id,date)） |
| `correlation` 表 | node_a, node_b, r, window, sample_size, updated_at（UNIQUE(node_a,node_b,window)） |
| `app_config` 表 | key, value, category, label, description, min_value, max_value, default_value, unit, updated_at |
| `MarketEdge` | +weightRule?/weightData?（可选，旧数据兼容） |
| `features` 表 | +data_driven、mixed_mode 开关 |

**不可回退约定**（V1/V2 修正，V3 已遵守）：`origin` 双义不改回、`description` 可选、`viewMode` 2D/3D 通用、撤销栈语义、行情刷新不入撤销栈。

---

## 7. 实测与验证记录（关键结果）

| 项 | 结果 |
|---|---|
| 单测 | V2 68 项 → V3 **93 项全绿**（新增 25 项） |
| 类型检查 | 前后端零错误 |
| 生产构建 | 通过 |
| 真实行情 | 17 板块（新浪为主 + 美债 2 项；CoinGecko 降级） |
| 历史入库 | 3 节点 × 250 日 = 750 条（2025-12-02 ~ 2026-12-11） |
| 相关性矩阵 | 3 对（csi300↔gem r=0.99、ashare↔csi300 r=0.98、ashare↔gem r=0.98） |
| 三模式切换 | 真机验证按钮/α 滑块/边样式/图例正常，零运行时错误 |
| 后台配置 | 5 项参数带帮助元数据，更新/校验/reset/自动重算/手动重算全通过 |
| 公网验证 | 资源 hash 与本地一致、全部接口正常 |

---

## 8. 已知限制与风险（接手注意）

1. **CoinGecko 不可达**：沙箱与线上均拿不到（000/超时），BTC/ETH 无真实行情；代码就绪，你本地网络正常时可能可用。
2. **相关性覆盖窄**：仅 A 股 3 指数有历史，数据模式主要影响这几个板块；扩充需接入更多历史源（V4 可考虑）。
3. **美债是利率差值近似**：changePercent 用最近两日收益率差（百分点），非标准涨跌幅，供推演用。
4. **后台无鉴权**：V3 基础版，`/api/admin/*` 任何人可改；V4 必须接入用户分级鉴权。
5. **LLM Key 安全**：DeepSeek key 曾明文出现在对话中，建议轮换；新 key 只写 `.env`。
6. **git 未提交**：V3 全部改动本轮收尾时才提交（见推送包章节）。

---

## 9. 运行与验证命令

```bash
cd market-link
# 环境：node 用 v22（本机 /root/.nvm/versions/node/v22.22.3/bin；PATH 里的 v22.13.1 已失效）
export PATH="/root/.nvm/versions/node/v22.22.3/bin:$PATH"

pnpm install
pnpm dev:all          # 后端 + 前端（Vite 代理 /api）
pnpm build            # 生产构建 -> dist/
pnpm test             # 全部单测（93 项）
pnpm typecheck:server # 后端类型检查
pnpm start            # 单端口全栈（Hono 托管 dist + /api）
```

---

## 10. 后续阶段待办

- **V2.1 OCR**（延后）：`/api/ocr` 接口与前端占位已预留，未实现；V4 产品化前补，可纳入 `ocr_enabled` 开关。
- **V4 产品化**：用户注册/分级、鉴权（含 `/api/admin/*`）、数据看板、功能开关分级生效、云部署 + HTTPS、用户自带行情源。
- **V3 可增强**：扩充历史源（美股/港股/期货）以扩大相关性覆盖；CoinGecko 备用源；数据边方向语义优化。

---

## 11. 交接自查清单

- [ ] 已读第 4 节，理解开发过程中的关键决策变更（尤其 FRED→财政部、代理 CA、重试优化）
- [ ] 已读第 6 节不可回退约定
- [ ] 已按第 9 节命令跑通 93 项单测
- [ ] 已知第 8 节限制（CoinGecko、相关性覆盖窄、后台无鉴权）
- [ ] V4 接手时优先处理 `/api/admin/*` 鉴权与 OCR

---

*免责声明：本工具为金融认知与情景推演沙盘，不构成任何投资建议。*
