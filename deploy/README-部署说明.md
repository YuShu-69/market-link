# MarketLink 汇脉 · V4 部署说明（阿里云香港轻量）

> 状态：**配置就绪，尚未实际部署**（代码先行、部署后置）。本文档供部署时在服务器上照做。
> 架构：单端口全栈（Hono 托管 `dist/` + `/api`，监听 3001）→ Caddy 反向代理 + 自动 HTTPS → pm2 守护。

## 0. 前置条件（需你准备）

| 项 | 说明 |
|---|---|
| 云服务器 | 阿里云香港轻量应用服务器（免备案），Ubuntu 22.04+ |
| 域名 | `www.yechuge888.com` 临时域名，正式域名待注册后替换；解析 A 记录到服务器 IP |
| Node | v22（项目用 `node:sqlite`，必须 v22+） |
| 密钥 | `.env` 中的 `JWT_SECRET` / `ENCRYPT_KEY` / `LLM_API_KEY`（见《V4 密钥管理指南》） |
| 主体信息 | 夜楚阁网络科技 / 1762216231@qq.com（协议页已用） |

## 1. 服务器初始化（一次性）

```bash
# Node 22（用 nvm）
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.0/install.sh | bash
source ~/.bashrc
nvm install 22

# pnpm + pm2 + Caddy
npm i -g pnpm pm2
apt install -y caddy sqlite3

# 建日志目录
mkdir -p /var/log/marketlink /var/log/caddy
```

## 2. 部署应用

```bash
# 代码放到 /opt/market-link
cd /opt
git clone https://github.com/YuShu-69/market-link.git market-link
cd market-link
pnpm install --frozen-lockfile
pnpm build            # 生成 dist/

# 配置 .env（把密钥填进去；切勿提交）
cp .env.example .env
nano .env             # JWT_SECRET / ENCRYPT_KEY / LLM_API_KEY / PORT=3001

# pm2 启动 + 开机自启
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup           # 按提示执行生成的命令
```

## 3. 配置 Caddy（HTTPS 自动）

```bash
cp deploy/Caddyfile /etc/caddy/Caddyfile
# 编辑其中的域名为你的正式域名
nano /etc/caddy/Caddyfile
systemctl reload caddy
```

Caddy 自动申请 Let's Encrypt 证书。确认 `https://www.yechuge888.com` 可访问。

## 4. 配置自动备份（每 15 天，保留 30 天）

```bash
chmod +x deploy/backup.sh
crontab -e
# 加一行（每月 1 号、16 号凌晨 3 点）：
# 0 3 1,16 * * /opt/market-link/deploy/backup.sh >> /var/log/marketlink/backup.log 2>&1
```

## 5. 验证

```bash
curl -s https://你的域名/api/health        # 应返回 ok:true
curl -s https://你的域名/api/auth/me       # 未登录返回 authenticated:false
pm2 logs marketlink                        # 看启动日志无报错
```

## 6. 更新部署

```bash
cd /opt/market-link
git pull
pnpm install --frozen-lockfile
pnpm build
pm2 restart marketlink
```

## 7. 注意事项

- **.env 不进 git**：所有密钥只在服务器 `.env`，不要提交。
- **ENCRYPT_KEY 不可丢**：丢失则数据库已加密的 API Key 全部作废（见密钥管理指南）。
- **SQLite 单实例**：pm2 用 fork 单实例；用户量增大后迁 PostgreSQL（V3 已预留 driver）。
- **数据合规**：用户数据存香港服务器，隐私政策已明确告知。
- **备案**：香港节点免备案但国内访问有延迟；如需国内 CDN/加速，另评估备案。

## 8. 部署清单核对

- [ ] 域名解析生效、Caddy 证书签发成功、HTTPS 可访问
- [ ] pm2 守护、开机自启、日志正常
- [ ] `.env` 三密钥配置正确
- [ ] 默认管理员 admin 首次登录后改密
- [ ] 备份 cron 生效（手动执行一次 backup.sh 验证）
- [ ] 协议页 / 登录页 / 脑图页均可访问
