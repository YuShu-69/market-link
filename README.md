# MarketLink 汇脉 · 市场关联脑图（V4 产品化版）

> 当前版本：**V4.2 已完成并沙盒上线**（用户体系 + 鉴权 + 会员运营 + 管理后台），V4.3（自定义行情源 / OCR）待启动。
> 演进：V1 纯前端 2D/3D 脑图沙盘 → V2 AI 新闻分析 + 正式后端 → V3 真实行情 + 历史相关性动态权重 → V4 产品化（用户/会员/运营）。
> 配套交接文档：`V4_DEVELOPMENT_HANDOFF.md`（最新）、`V3_DEVELOPMENT_HANDOFF.md`、`V2_HANDOFF.md`。

## 一、运行

环境：**Node 22**（内置 `node:sqlite`，实验特性有警告但正常）+ pnpm。

```bash
cd market-link
pnpm install

# 一键同时启动前后端（开发推荐）
pnpm dev:all

# 或分别启动
pnpm server   # 后端 http://localhost:3001（托管 dist/ + /api 单端口）
pnpm dev      # 前端 http://localhost:5173（Vite 把 /api 代理到后端）

# 生产（单端口全栈，先 build 再 start）
pnpm build && pnpm start

# 校验
pnpm typecheck:server   # 后端类型检查
pnpm test               # 全部单测（140 项）
pnpm build              # 前端生产构建（含 tsc -b），产物在 dist/
```

**配置**：复制 `.env.example` 为 `.env`，关键项：

| 变量 | 说明 |
|---|---|
| `LLM_PROVIDER` / `LLM_API_KEY` / `LLM_MODEL` | LLM（默认 deepseek；**不填 Key 自动用 MockProvider**，可完整走通流程） |
| `JWT_SECRET` / `ENCRYPT_KEY` | V4 登录签名 / 密钥加密（**强随机生成，丢失后果见《V4密钥管理指南》**） |
| `PORT` / `DATABASE_URL` | 服务端口（默认 3001）/ SQLite 路径（默认 `server/data/market-link.db`） |

> `.env`、`V4_SECRETS_BACKUP.md`（密钥明文备份）均已 gitignore，不进源码/仓库。后端 Key 也可在管理后台填入（AES 加密存库，不明文回传）。

## 二、功能总览

### V1 基础 · 2D/3D 关联脑图
- 59 个内置板块（10 类）+ 专家规则边，BFS 传导（衰减/深度上限/环路保护/多父叠加/方向限定）+ 溯源链
- 红涨绿跌（国内）/ 蓝涨红跌（国际）双配色 + ↑↓ 箭头色弱友好编码
- 2D（Cytoscape）/ 3D（Three.js 发光球体、拖拽、自转、精准搜索聚焦）双模式共享联动数据
- 节点释义（59 条内置）、场景保存/加载、撤销重做（50 步）、键盘操控（方向键/WASD、`+/-`、`[]` 缩放、`0` 重置、`?` 帮助）
- WebGL2 不可用时自动降级 2D + 友好提示

### V2 · AI 新闻分析
- 文本/URL 输入 → DeepSeek/Mock 结构化输出 → 逐条修正 → 自动补节点/补边（`origin='ai'`）→ 应用联动
- 变更记录持久化 + 复演（刷新后还原新增节点）+ 完整详情展开 + 回撤/清除
- AI 每日限流（游客禁、注册 3 次/天、会员无限+每分钟上限）

### V3 · 真实行情 + 数据驱动
- 多源行情适配：新浪（股/汇/期货/黄金/原油）+ 美国财政部 CSV（美债，免 key）+ CoinGecko（加密，降级）
- 缓存降频（30s，可配）、指数退避重试、源健康状态
- 前端「实时行情」模式 + 连接状态提示
- 历史 250 日入库 + 60 日滚动 Pearson 相关性矩阵（|r|<0.3 过滤）+ 每日定时刷新
- 权重三模式：规则 / 数据 / 混合（α 可调）；数据边 2D 虚线青色 / 3D 青色 + 图例「相关性≠因果」

### V4.1 · 用户体系与鉴权
- 注册/登录/登出（bcrypt + JWT httpOnly Cookie，7 天）、找回/修改密码（核验完整邮箱 + 验旧密码）
- 4 档权限（游客/注册/会员/管理员）+ `requireAuth`/`requireRole` + 所有 `/api/admin/*` 加鉴权
- 封禁/解封（递增 `tokenVersion` 使旧 token 立即失效）、登录失败 5 次锁 15 分钟
- 数据隔离：业务数据 + 场景（localStorage 按用户分区）按 `user_id` 归属，跨用户不可读写
- 前端登录/注册/找回页 + 路由守卫；用户协议/隐私政策站内页
- 部署配置（`deploy/`）：Caddy HTTPS + pm2 守护 + 每 15 天备份（保留 30 天）——**配置已就绪，实际部署待服务器/域名**

### V4.2 · 会员与运营
- 会员档位（月 29.9 / 季 59.9 / 年 199，后台可改）、卡密（生成/导入/作废/兑换叠加，事务防重复）
- 到期每日定时降级 + 到期前 3 天站内提醒（用户私有通知）
- 用户中心（资料/会员/兑换/在线购买/改密/邮箱脱敏）
- 管理后台：用户管理、卡密管理、会员开通、功能开关、API Key（AES 加密）、公告、数据看板（PV/UV 埋点）、日志、支付预留
- 会员购买页（档位/权益/价格后台可改/微信二维码后台可上传/支付预留引导）
- 公告触达：重要公告首页悬浮横幅轮播、站内信息通知铃铛（红点未读数）
- 站点页脚：版权 + ICP 备案号（后台可自定义）
- 审计：后台所有写操作记入操作日志

## 三、后端 API（摘要）

| 类目 | 端点 |
|---|---|
| 认证 | `/api/auth/{register,login,logout,me,change-password,forgot-password,nickname}` |
| AI | `POST /api/analyze`（功能开关 + 限流 + 额度） |
| 图数据 | `GET/POST /api/graph/custom`、`/rollback`、`DELETE /:id`（按归属隔离） |
| 日志 | `GET/POST /api/analysis/logs`（按归属隔离） |
| 会员 | `/api/member/{me,plans,redeem,notices,notices/read}` |
| 行情/权重 | `/api/quotes*`、`/api/history/*`、`/api/weights*` |
| 公告/站点 | `GET /api/announcements`、`GET /api/site/info`、`POST /api/visit` |
| 后台（admin） | `/api/admin/{users,cards,memberships,features,secret,qrcode,announcements,dashboard,logs,config,recalc,payments}/*` |
| 系统 | `GET /api/health`、`/api/features` |

完整路由见 `server/routes/`。所有后台接口 `requireRole('admin')`。

## 四、技术栈与架构

- **前端**：React 18 + TypeScript + Vite + Zustand + Cytoscape.js（2D）+ Three.js（3D）+ react-router-dom
- **后端**：Hono + `@hono/node-server` + Node 22 `node:sqlite` + Drizzle（sqlite-proxy 桥接）
- **认证**：bcryptjs（哈希）+ jose（JWT HS256）+ AES-256-GCM（密钥加密）
- **部署**：单端口全栈（Hono 托管 `dist/` + `/api` 同源），Caddy 反代 HTTPS

```
浏览器 ──Cookie(JWT)──> Hono 单端口 ──> 认证/权限中间件 ──> 业务路由
                                    ├──> LLM Provider（DeepSeek/Mock）
                                    ├──> 行情适配层（新浪/财政部/CoinGecko）
                                    └──> SQLite（node:sqlite）
```

## 五、质量与线上

- **140 项单测全绿**（28 个测试文件）、前后端类型零错误、生产构建通过
- 沙盒线上全栈版：`https://af9383bc42427aac2.app.workbuddy.host/?sharecode=FNL75ELUJO`（sharecode 为访问凭据，必须完整保留）
- 真机 + 公网双重验证：认证/权限/会员/公告/埋点/数据隔离/页脚全部通过

## 六、文件地图（关键）

| 模块 | 文件 |
|---|---|
| 脑图核心 | `src/types.ts`、`src/config/{defaultGraph,categories,descriptions}.ts`、`src/engine/{propagate,color,weight,trace}.ts` |
| 画布/面板 | `src/components/GraphCanvas.tsx`、`GraphCanvas3D.tsx`、`NodePanel.tsx`、`Toolbar.tsx`、`Legend.tsx` |
| AI | `src/ai/`、`src/store/aiStore.ts`、`src/components/AI{Input,Result,DataManager}*.tsx` |
| 认证/会员 | `server/auth/`、`server/middleware/`、`server/routes/{auth,member}.ts`、`server/services/membership*.ts` |
| 运营后台 | `server/routes/adminOps.ts`、`server/engine/{featureFlags,configService,correlation}.ts`、`src/pages/AdminCenter.tsx` |
| 前端页面/状态 | `src/AppRouter.tsx`、`src/pages/`、`src/store/{authStore,featureStore,graphStore}.ts`、`src/hooks/` |
| 数据库 | `server/db/{schema,client}.ts`（DDL + 幂等迁移） |
| 部署 | `deploy/`（Caddyfile / ecosystem.config.cjs / backup.sh / 说明） |
| 交接文档 | `V4_DEVELOPMENT_HANDOFF.md`、`V3_DEVELOPMENT_HANDOFF.md`、`V2_HANDOFF.md` |

## 七、给接手开发者的提示

### 不可回退约定
- `MarketEdge.source` = 触发节点 id，`origin` = 关联来源（rule/data/user/ai）——**不要改回 source 重复定义**
- `MarketNode.description` 可选，读取用 `getNodeDescription(id, node.description)` 兜底
- `viewMode` 默认 `'3d'`；WebGL2 失败自动降级 2D + 提示，勿移除保护
- 行情刷新、模式切换**不入撤销栈**
- 场景按用户分区存 localStorage（`:guest` / `:u<id>`），切登录态由 AppRouter 重载
- 密钥不入库不明文回传；后台填的 Key AES 加密存 `app_config`

### 常见改动速查
| 要做什么 | 改哪里 |
|---|---|
| 增删板块/专家规则 | `src/config/defaultGraph.ts` 的 `NODE_SEEDS`/`EDGE_SEEDS` |
| 改板块释义 | `src/config/descriptions.ts` |
| 改配色/传导参数 | `src/engine/color.ts`、`src/config/categories.ts` |
| 改 AI 提示词 | `server/llm/prompt.ts` |
| 改会员价格/版权/备案/微信 | 管理后台「后台配置」或 `server/db/client.ts` 的 `app_config` 默认项 |
| 增删后端接口/表 | `server/routes/`、`server/db/schema.ts` + `client.ts` DDL |
| 改样式 | `src/styles.css` |

### 待办（后续阶段）
- **T9 实际部署**：阿里云香港服务器 + 域名 + HTTPS，按 `deploy/README-部署说明.md`
- **V4.3（T24–T26）**：自定义行情源（用户自带 Key + 加密）、OCR（预留开关 + 选型）、全量联调
- **GitHub 备份**：本地仓库仍停在 V3 commit，V4 改动需生成推送包由用户在本地推送

---

*免责声明：本工具为金融认知与情景推演沙盘，不构成任何投资建议。*
