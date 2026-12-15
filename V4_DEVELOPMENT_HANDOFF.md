# MarketLink 汇脉 · V4 开发阶段工作交接文档

> 文档用途：供接手 AI / 开发者对齐 V4 **实际交付进度**、开发过程细节、关键决策，作为后续批次起点。
> 阶段：V4（产品化：用户体系 + 鉴权 + 会员运营 + 云部署）—— V4.1/V4.2 已完成上线，V4.3 待启动
> 配套：资料库《V4开发任务清单》《V4技术架构方案》《V4功能清单与分期》、PRD v1.6、`V3_DEVELOPMENT_HANDOFF.md`
> 状态更新：2026-12-16

---

## 1. V4 范围与分期

| 期 | 内容 | 任务 | 状态 |
|---|---|---|---|
| **V4.1 地基** | 用户体系 + JWT 鉴权 + 4 档权限 + 数据隔离 + 游客限制 + AI 限流 + 防暴破 + 前端登录页 + 云部署 + 协议 | T1–T11 | ✅ 完成并沙盒上线（T9 仅配置、未实际部署） |
| **V4.2 会员与运营** | 会员卡密 + 用户中心 + 管理后台 + 公告 + 看板 + 日志 + 风控 + 支付预留 | T12–T23 | ✅ 完成并沙盒上线 |
| **V4.3 扩展** | 自定义行情源 + OCR | T24–T26 | ⬜ 未开始 |

批次：A 认证地基(T1–T7) → B 前端+部署(T8/T10/T9/T11) → C 会员核心(T12–T23) → D 扩展(T24–T26)。
**策略确认**：按 V4.1 批次 A 开始、**代码先行部署后置**。

---

## 2. 已完成：批次 A 后端（V4-T1 ~ T7）

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T1 | 数据库扩展（8 张新表 + users 重构 + 业务表 user_id）+ 默认管理员 | `server/db/schema.ts`、`client.ts`、`server/auth/bootstrap.ts` |
| T2 | 注册/登录/登出 + bcrypt 哈希 + JWT(httpOnly Cookie) | `server/routes/auth.ts`、`server/auth/crypto.ts` |
| T3 | 鉴权中间件 + 4 档权限 + `/api/admin/*` 全加 admin 鉴权 | `server/middleware/auth.ts`、`routes/adminConfig.ts` |
| T4 | 找回/修改密码（验旧、核实邮箱+原密码、tokenVersion 递增） | `server/routes/auth.ts` |
| T5 | 业务表 user_id 归属（迁移脚本幂等补列） | `server/db/client.ts` migrateAddUserId |
| T6 | 游客禁 AI + 注册用户 3 次/天 + 会员每分钟上限 + 操作日志 | `server/middleware/rateLimit.ts`、`routes/analyze.ts` |
| T7 | 登录失败 5 次锁 15 分钟 + 防枚举 | `server/routes/auth.ts` login_attempts |

**新增 API**：
`POST /api/auth/register`（注册）、`POST /api/auth/login`（登录）、`POST /api/auth/logout`、`GET /api/auth/me`（当前用户）、`POST /api/auth/change-password`（改密）、`POST /api/auth/forgot-password`（找回）。

**安全实现**（`server/auth/crypto.ts`）：
- 密码：bcryptjs 成本因子 10，明文永不落库/回传
- JWT：jose HS256，httpOnly + SameSite Cookie，7 天，payload 含 userId/role/tokenVersion
- AES-256-GCM：加密系统/用户 API Key，密文带认证标签；密钥由 ENCRYPT_KEY 经 SHA-256 派生 32 字节
- 封禁/改密递增 tokenVersion → 旧 token 立即失效

**权限矩阵（后端强制）**：游客=仅脑图（AI 401）；user=AI 3 次/天；member/admin=AI 无限+每分钟 30 次上限；后台接口仅 admin。

---

## 3. 关键决策与开发过程细节

### 3.1 密钥处理（你已确认强随机生成）
- `JWT_SECRET` / `ENCRYPT_KEY` 用 `crypto.randomBytes(32)` 生成（base64url 43 字符），写入 `market-link/.env`
- 本地明文备份 `market-link/V4_SECRETS_BACKUP.md`（已 gitignore，含醒目标注）
- 资料库《V4 密钥管理指南》（无明文，含位置/作用/恢复/轮换流程）：https://www.workbuddy.cn/space/d/9DuewyJvOK6db2FRRIzeNZ
- **原则**：明文密钥不进 git/资料库/前端；ENCRYPT_KEY 丢失则已加密数据不可恢复

### 3.2 默认管理员
- 账号 `admin` / 初始密码 `admin`（按你要求账号密码一样），bcrypt 哈希入库
- `must_change_password=1`，前端首次登录引导改密（待 T8 实现）
- 幂等插入（users 表无 admin 时才建）

### 3.3 🔴 关键 bug 修复：users 表重建导致重启丢用户
- **现象**：初版 T1 在 initDb 里无条件 `DROP TABLE users`，每次服务重启所有注册用户被清空
- **根因**：V2 占位表迁移逻辑用了无条件 DROP
- **修复**：改为 `CREATE TABLE IF NOT EXISTS` + `migrateUsersSchema()` 条件迁移——只在检测到旧结构（有 handle 无 username）时才迁移，且旧表为空才 DROP 重建，非空则 ALTER 渐进加列
- **验证**：注册用户 → 重启服务 → 用户仍可登录 ✅

### 3.4 🔴 关键 bug 修复：找回密码后登录仍锁
- **现象**：登录失败 5 次锁定后，即使找回密码成功仍无法登录（锁 15 分钟未解）
- **修复**：forgot-password 成功后清除 `login:<username>` 锁
- **验证**：锁定 → 找回密码 → 立即登录成功 ✅

### 3.5 测试隔离问题修复
- V3 遗留 config 单测假设 corr_window=60，但库值被测试改过（30）导致失败
- 修复：改为"读当前值校验在合法范围"，不依赖可变库状态

### 3.6 AI 限流的兼容性取舍
- 按权限矩阵，游客 AI ❌——给 `/api/analyze` 加身份校验后，未登录调用返回 401
- 这会改变 V3 线上"游客可用 AI"的行为；配套前端登录页在批次 B（T8）
- **发布注意**：V4.1 整体发布前需完成 T8，否则线上游客 AI 功能会 401

---

## 4. 实测记录（批次 A）

| 项 | 结果 |
|---|---|
| admin 登录 | ✅ 成功，role=admin，邮箱脱敏 admi***@marketlink.local |
| /auth/me | ✅ 带 Cookie authenticated=true |
| admin 接口鉴权 | ✅ 带 Cookie 200；无 Cookie 401；普通用户 403 |
| 注册 | ✅ 成功、邮箱脱敏、重复 409 |
| AI 限流 | ✅ 注册用户第 4 次 429；游客 401 |
| 改密 | ✅ 验旧成功、requireRelogin、旧 Cookie 失效 |
| 找回密码 | ✅ 邮箱+原密码核实、解锁、新密码可登录 |
| 登录锁定 | ✅ 5 次锁定 15 分钟 |
| 重启数据持久 | ✅ 注册用户重启后仍可登录 |
| 门禁 | 102 单测全绿、前后端类型零错误、构建通过 |

> 注：联调时 DeepSeek 返回 HTTP 402（余额不足）——用户 Key 额度需充值，与 V4 逻辑无关。

---

## 5. 已完成：批次 B（前端 + 部署配置，T8/T10/T9/T11）

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T8 | 登录/注册/找回页 + 路由守卫 + 工具栏登录态（用户菜单/后台入口按角色） | `src/pages/AuthPages.tsx`、`src/AppRouter.tsx`、`src/components/RouteGuard.tsx`、`src/store/authStore.ts`、`src/auth/api.ts`、`main.tsx` |
| T10 | 用户协议 / 隐私政策站内页（主体夜楚阁/邮箱/域名/生效日期 2027-01-30 已填） | `src/pages/legal/LegalPages.tsx` |
| T9 | 部署配置（Caddy HTTPS + pm2 守护 + 备份 cron + 部署说明）——**仅配置，未实际部署** | `deploy/Caddyfile`、`ecosystem.config.cjs`、`backup.sh`、`README-部署说明.md` |
| T11 | 前后端联调验收（真机浏览器走通注册/登录/权限/路由/协议） | 见下方实测 |

**路由结构**：`/`(脑图，游客可看)、`/login`、`/register`、`/forgot`、`/legal/terms`、`/legal/privacy` 公开；`/me`、`/admin/*` 受守卫（V4.2 具体化占位）。

### 🔴 关键 bug 修复：多路由白屏
- **现象**：访问 `/legal/terms` 等子路径白屏（`(empty page)`）
- **根因**：`vite.config.ts` 的 `base: './'` 使子路径资源解析为 `/legal/assets/...` → 404
- **修复**：`base: '/'`（绝对路径）；V1–V3 单页 `/` 未暴露此问题，V4 多路由必须改
- **验证**：修复后协议页正常渲染 ✅

### 批次 B 实测
- 登录页视觉：深色渐变 + 紫/青光晕 + 居中卡片，排版正常（截图确认）
- 注册 testuser1 → 自动跳转 `/` → 工具栏显示用户 chip ✅
- 注册用户：后台配置按钮隐藏（后端已加鉴权）✅
- 登出 → 工具栏显示登录/注册；游客访问 `/admin` 跳 `/login` ✅
- admin 登录 → 后台配置按钮可见；`/admin` 停留（V4.2 占位页）✅
- 协议页：主体/免责声明/香港存储/邮箱全部正确显示 ✅
- 门禁：102 单测全绿、前后端类型零错误、构建通过

## 6. 已完成：批次 C（会员与运营，T12–T23）

| 任务 | 内容 | 实现位置 |
|---|---|---|
| T12/T13/T14 | 会员档位（月29.9/季59.9/年199）+ 卡密体系（生成/导入/作废/兑换叠加，事务防重复）+ 到期降级提醒 | `server/services/membership.ts`、`routes/member.ts`、`membershipScheduler.ts` |
| T15 | 用户中心（资料/会员/兑换/改密/邮箱脱敏） | `src/pages/UserCenter.tsx`、`/api/auth/nickname` |
| T16/T17 | 后台用户管理（封禁/改密/调级）+ 卡密管理（生成/导入/作废/统计）+ 手动开通会员 | `server/routes/adminOps.ts`、`src/pages/AdminCenter.tsx` |
| T18 | 功能开关 + API Key（AES 加密存、不明文回传） | `adminOps.ts` `/admin/secret/*` |
| T19 | 公告系统（发布/编辑/删除） | `adminOps.ts` `/admin/announcements` |
| T20 | 数据看板（用户/会员/活跃/AI/PV/UV + 今日/7天/30天 + 趋势） | `adminOps.ts` `/admin/dashboard` |
| T21 | 日志查询（登录/操作/AI） | `adminOps.ts` `/admin/logs` |
| T22 | 微信支付预留（下单/回调占位） | `adminOps.ts` `/admin/payments/*` |

**会员核心关键实现**：
- 卡密兑换用 `BEGIN IMMEDIATE` 事务 + 条件更新 `WHERE status='unused'`（changes===1 才继续），防并发重复兑换
- 时长叠加：未过期从 `expires_at` 顺延，否则从 now 起算
- memberships.user_id 唯一索引支撑 UPSERT
- 每日 03:00 定时检查过期降级 + 到期前 3 天提醒

**批次 C 实测**：admin 生成 3 张月卡 → 注册 vipuser → 兑换（role=member、30天）→ 重复兑换被拒 → 叠加第二张（60天）；普通用户访问后台 403；看板数据准确；API Key 加密存储（密文不含明文、读取只回传 configured）；公告发布成功；真机管理后台 6 Tab + 用户中心全部渲染正常、零错误。门禁：109 单测全绿（新增 7 项会员测试）、类型零错误、构建通过。

**待办提醒**：后台 `/admin/secret/llm` 存的加密 Key 尚未接入 LLM provider（当前 LLM 仍读 `.env` 的 LLM_API_KEY）——接入需解密读取，为避免破坏已验证的 DeepSeek 联调暂未改，正式部署前可按需接入。

## 6.5 用户反馈的 5 点优化（2026-12-15 完成）

| # | 问题 | 修复 |
|---|---|---|
| 1 | 改密只验旧密码，邮箱脱敏失去意义 | `/api/auth/change-password` 增加完整邮箱核验（`email` 参数与库中一致才通过）；前端改密表单加"完整注册邮箱"字段与说明 |
| 2 | 管理员取消会员后，用户中心仍显示会员到期时间 | 新增 `revokeMembership()`（删会员记录+降级）；`getMembership()` 按真实 role 判断，非 member/admin 一律返回 null；后台改角色为 user/admin 时自动调用清除 |
| 3 | 后台改会员身份无法设时长（变永久） | `/admin/users/:id/role` 设为 member 时接受 `days` 参数（1-3650，默认30），复用 `grantMembership` 叠加；前端角色下拉选 member 时弹窗输入天数 |
| 4 | 用户中心无购买会员入口 | 新增会员购买页 `/member-plans`（档位/权益/价格/微信引导）；`GET /api/member/plans` 公开返回；价格(price_month/quarter/year)与微信号(contact_wechat)存 app_config 后台可改即时生效；支付预留（引导加微信买卡密→用户中心兑换）；用户中心加入口 |
| 5 | AI 3 次用完提示无引导 | 限流错误带 `code=QUOTA_EXCEEDED` → client 透传 → aiStore 存 errorCode → AI 输入面板显示"查看会员档位，解锁无限分析 →"跳转会员页 |

**关键实测**：改错邮箱被拒/对邮箱成功；后台设45天用户显示45天；取消会员后 membership=null、role=user；改后台价格 29.9→39.9 与微信号后购买页即时更新；第4次 AI 返回 QUOTA_EXCEEDED；会员页视觉与改密表单真机验证通过。门禁：117 单测全绿（新增4项）、类型零错误、构建通过。

> 注：优化点4的价格/微信配置新增在 client.ts DDL（INSERT OR IGNORE），已存在的库重启后自动补齐；`updateConfig` 已支持无范围约束的字符串值（微信号）。

## 6.6 用户反馈的 4 点优化（2026-12-15 完成）

| # | 问题 | 修复 |
|---|---|---|
| 1 | 限流引导文案 | 「查看会员档位，解锁无限分析」改为「购买会员，解锁无限分析」 |
| 2 | 用户中心无在线购买按钮 | 兑换按钮旁加「🛒 在线购买会员」按钮，跳转 `/member-plans` |
| 3 | 会员页无作者微信二维码 | 内置二维码 `public/wechat-qrcode.png`（用户提供的底图）；`GET /api/member/plans` 增 `qrcode` 字段；后台配置面板加二维码上传区（`PUT/GET /api/admin/qrcode`，base64 data URL 存 app_config `wechat_qrcode`，category=asset 不污染配置面板，限 PNG/JPEG/WEBP/GIF ≤1MB，可恢复默认） |
| 4 | 公告仅后台可见、未触达用户 | 公告加 `category`（important/info）+ 存量库幂等迁移；`GET /api/announcements` 公开（已发布+未过期）；首页悬浮横幅（重要公告轮播/可关闭，localStorage 记 id）；工具栏通知铃铛（站内信息收纳，红点未读数、点击已读、全部已读）；后台发布页加分类选择 + 撤回/发布开关 |

**关键实测**：两类公告发布后公开接口正确分类过滤（草稿/过期不返）；首页横幅显示 3 条重要公告轮播、点关闭切下一条；铃铛红点=1、点条目红点消失并展开正文；二维码上传/校验/恢复默认全通过、购买页图片加载成功；后台二维码上传区视觉正常。门禁：**122 单测全绿**（新增5项）、类型零错误、构建通过。

> 注：公告 `category` 列由 `migrateAnnouncementCategory()` 幂等迁移（存量库自动 ALTER，默认 important 兼容旧公告）；二维码 base64 存 `app_config`（category=asset），`invalidateConfigCache()` 保证上传后即时生效；已读/关闭状态存 localStorage（`market-link:notice-read` / `market-link:banner-closed`）。

## 6.7 Bug 修复：能封禁但解封不了（2026-12-15）

**现象**：后台封禁用户生效（无法登录），但点解封后刷新仍是 banned、用户仍无法登录。

**根因**：`POST /admin/users/:id/ban` 参数读取错位——前端 `act()` 把 `{banned:boolean}` 放 **JSON body**，后端却读 `c.req.query('banned')`（query string）。封禁时读不到 query→默认 `'1'`→歪打正着封禁成功；解封时 body 传 `false` 被忽略→仍默认 `'1'`→**又封一次**，永远解不开。

**修复**：后端改为 body 优先、兼容 query；提取纯函数 `parseBanFlag(bodyValue, queryValue)` 统一判定（显式 `false/'false'/0/'0'`→解封，`true/'true'/1/'1'`→封禁，无参默认封禁兼容旧脚本）。封禁/解封均递增 `tokenVersion`（解封后需重新登录）。

**实测**：注册 bantest → 封禁(403 禁用) → 解封(status=active) → 登录 200 成功；历史 banned 用户也能正常解封/再封。门禁：**127 单测全绿**（新增 5 项参数解析回归测试）、类型零错误、构建通过。

## 6.8 补齐「打折扣」的 V4.1/V4.2 缺口（2026-12-15，除 T9 部署）

对照任务清单逐项核对后补齐 6 项（T9 按用户要求排除）：

| 任务 | 原缺口 | 补齐实现 |
|---|---|---|
| **T5 数据隔离** | 业务表补了 user_id 但路由未过滤 | 新增 `middleware/owner.ts`（登录归本人、游客/历史归初始管理员）；graph_changes 与 analysis_logs 的增删改查全按 user_id 过滤；`migrateOwnerAttribution()` 把存量 NULL 归 admin |
| **T6 游客限制** | 前端根本没有计数逻辑 | `utils/guestLimit.ts`（localStorage 按自然日）：游客仅可调控 1 个板块（同板块可反复调）+ 每天存 1 个场景，超限显示注册引导；AI 游客禁后端已有 |
| **T18 功能开关生效** | features 表只是存值不控制行为 | 后端 `engine/featureFlags.ts`（5s 缓存+即时失效）：关 ai_analysis → /api/analyze 返回 503；前端 `store/featureStore.ts` 关闭 data_driven/mixed_mode 时隐藏对应权重按钮并重置模式 |
| **T14 到期提醒触达** | 提醒只写 logs，用户看不到 | 新增 `user_notices` 表；到期前 3 天提醒写用户私有通知；`GET/POST /api/member/notices` 读写；通知铃铛合并私有通知（负 id 区分）+ 已读同步后端 |
| **T20 PV/UV 埋点** | 看板查 visits 但无写入，恒为 0 | `POST /api/visit` 埋点（前端每会话一次）；修复板块热度 SQL（改用 json 解析 added/modified_nodes 统计，原 SQL 拿 JSON 当 node_id 匹配是错的） |
| **审计 + 卡密作废** | 后台操作无审计；卡密有作废接口但前端无按钮 | adminOps 加审计中间件（所有写操作记 `admin_action` 日志）；用户中心/后台卡片列表补卡密作废按钮 |

**实测**：A/B 两用户数据隔离（A 存 B 看不到）；关 ai_analysis 后 analyze 503、关 data_driven 后权重按钮变「规则\|混合」；埋点后 PV 0→1、板块热度统计出真实节点；到期通知读写+已读同步正常；审计日志记录 admin 操作；卡密作废点击后统计 0→1。门禁：**137 单测全绿**（新增 10 项）、类型零错误、构建通过。

## 6.9 场景隔离遗漏 + 后台滚动（2026-12-16）

| 问题 | 修复 |
|---|---|
| 用户 A 能看到用户 B 的场景（T5 遗漏：场景存全局 localStorage key） | 场景按用户分区：`market-link:scenarios:u<id>`，游客用 `:guest`；store 加 `setScenarioOwner(userId)`，AppRouter 监听登录态切换分区并重载；V3 存量全局 key 一次性迁移到 guest 分区 |
| 后台管理页过长无法滚动（body overflow:hidden） | `.admin-page` 改 `height:100vh; overflow-y:auto`，`.admin-tabs` sticky 固定顶部；同类长页面 `.legal-page`（用户中心/会员页/协议页）一并加滚动 |

**实测**：isoA 存场景落在 `scenarios:u9`，isoB 登录显示「暂无已保存场景」看不到 A 的；后台卡密 Tab 内容高 1114>视口 577 可滚到底、tabs sticky top=0；零运行时错误。门禁：**140 单测全绿**（新增 3 项场景隔离）、类型零错误、构建通过。

## 6.10 站点版权与备案号（2026-12-16）

**需求**：网站显示版权 + ICP 备案号，后台可自定义。

**实现**：
- `app_config` 新增 3 项（category=`legal`，不污染现有参数分类）：`site_copyright`（默认 © 2026 夜楚阁网络科技 版权所有）、`site_icp`（默认空）、`site_icp_link`（默认 https://beian.miit.gov.cn）
- 公开接口 `GET /api/site/info`（游客可读，改后即时生效）
- `src/components/SiteFooter.tsx`：各独立页面（登录/用户中心/会员页/协议页/后台）放底部；全屏脑图页用 compact 细条（底部 25px，不遮挡画布）；备案号留空不显示、有值时可点击跳转备案查询链接
- 后台配置面板新增「站点法律信息」分区，管理员可改版权/备案号/查询链接

**实测**：公开接口返回默认值；后台改版权/备案号后即时生效；各页面页脚均渲染、备案号可点击；后台配置区视觉正常。**备案号默认留空**（用户尚未备案，不显示假号），填真实号后才展示。门禁：140 单测全绿、类型零错误、构建通过。

## 7. 当前阶段成果总览（截至 2026-12-16）

### 7.1 交付清单（V4.1 + V4.2 + 11 项上线后优化）

| 类别 | 内容 | 状态 |
|---|---|---|
| V4.1 地基（T1–T11） | 8 张新表 + users 重构 + 默认管理员、注册/登录/登出 + bcrypt + JWT(httpOnly Cookie)、鉴权中间件 + 4 档权限 + admin 接口全加鉴权、找回/改密、数据隔离、游客限制 + AI 限流、登录锁定、前端登录/注册/找回页 + 路由守卫、协议页、部署配置 | ✅ |
| V4.2 运营（T12–T23） | 会员档位/卡密（生成/导入/作废/兑换叠加）、到期降级+提醒、用户中心、后台用户/卡密/会员/功能/Key/公告/看板/日志管理、支付预留 | ✅ |
| 上线后 5 点优化 | 改密验邮箱、取消会员清数据、后台设会员时长、会员购买页、AI 限流引导 | ✅ |
| 上线后 4 点优化 | 引导文案、用户中心在线购买按钮、微信二维码（后台可上传）、公告横幅+站内通知铃铛 | ✅ |
| bug 修复 | 能封禁不能解封（参数读取错位） | ✅ |
| 6 项缺口补齐 | T5 数据隔离、T6 游客限制、T18 开关生效、T14 提醒触达、T20 PV/UV 埋点、审计+卡密作废 | ✅ |
| 2 项修复 | 场景数据隔离（localStorage 按用户分区）、后台/长页面滚动 | ✅ |

### 7.2 最终质量指标

- **单测**：140 项全绿（28 个测试文件）；V4 阶段累计新增 47 项（V3 末 93 → 140）
- **类型检查**：前后端均零错误
- **构建**：生产构建通过
- **线上**：沙盒全栈版已上线，资源 hash 与本地一致；公网实测认证/权限/会员/公告/埋点/隔离全通过
- **线上链接**：`https://af9383bc42427aac2.app.workbuddy.host/?sharecode=FNL75ELUJO`

### 7.3 V4 新增文件地图（关键）

| 模块 | 文件 |
|---|---|
| 认证 | `server/auth/{crypto,bootstrap}.ts`、`server/middleware/{auth,owner,rateLimit}.ts` |
| 用户/会员 | `server/routes/{auth,member}.ts`、`server/services/{membership,membershipScheduler}.ts` |
| 运营后台 | `server/routes/adminOps.ts`、`server/engine/{featureFlags,configService}.ts` |
| 通知/埋点 | `server/middleware/owner.ts`、`server/routes/features.ts`（visit）、`server/engine/featureFlags.ts` |
| 前端页面 | `src/pages/{AuthPages,UserCenter,AdminCenter,MemberPlans}.tsx`、`src/pages/legal/LegalPages.tsx` |
| 前端状态 | `src/store/{authStore,featureStore}.ts`、`src/hooks/useAnnouncements.ts`、`src/utils/guestLimit.ts` |
| 前端组件 | `src/components/{RouteGuard,NotificationBell,AnnouncementBanner,WebGLNotice}.tsx`、`src/AppRouter.tsx` |
| 部署 | `deploy/{Caddyfile,ecosystem.config.cjs,backup.sh,README-部署说明.md}` |

### 7.4 数据模型关键约定（V4）

- `users`：`role`（user/member/admin）、`status`（active/banned）、`token_version`（封禁/改密递增使旧 token 失效）
- `memberships`：`user_id` 唯一（一人一条），兑换/开通叠加时长，取消会员删记录
- `cards`：`code` 唯一 + 事务兑换防重复，`status`（unused/used/void）
- `user_notices`：用户私有通知（会员到期提醒），与全局 announcements 分离
- `visits`：PV/UV 埋点（前端每会话一次）
- 业务数据归属：登录归本人、游客/历史归初始管理员；场景按 `user_id` 分区存 localStorage

---

## 8. 待办（后续阶段）

- **T9 实际部署**：需你准备阿里云服务器/域名/证书，按 `deploy/README-部署说明.md` 执行（代码先行部署后置）
- **V4.3（T24–T26）**：自定义行情源（用户自带 Key + 加密）、OCR（预留开关 + 选型实现）、全量联调
- **realtime_data 开关**：V3 遗留开关当前为 false 但未接入行为控制，如需"开关关=功能禁用"需补齐
- **跨设备场景同步**：场景存 localStorage 按用户分区，不同设备不共享；如需跨设备需上云端
- **源码备份/GitHub**：V4 全部改动尚未提交 git（本地仓库仍停在 V3 commit `2d84e2f`），建议生成推送包备份

---

## 9. 不可回退约定

`MarketEdge.origin` 双义不改回、`description` 可选、`viewMode` 2D/3D 通用、撤销栈语义、行情刷新/模式切换不入撤销栈；单端口全栈；Key 不入库不明文回传。

---

*免责声明：本工具为金融认知与情景推演沙盘，不构成任何投资建议。*
