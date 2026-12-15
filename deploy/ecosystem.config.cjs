/**
 * pm2 进程守护配置（V4-T9）。
 * 用法：pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup
 * 单端口全栈：Hono 托管 dist/ + /api，监听 3001。
 */
module.exports = {
  apps: [
    {
      name: 'marketlink',
      script: './node_modules/.bin/tsx',
      args: '--env-file-if-exists=.env server/index.ts',
      cwd: process.env.MARKETLINK_DIR || '/opt/market-link',
      instances: 1,               // SQLite 单文件，单实例；量大再迁 PostgreSQL 后扩容
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
      },
      // .env 由 tsx --env-file-if-exists 加载；生产应在服务器 .env 配好所有密钥
      max_memory_restart: '512M',
      error_file: '/var/log/marketlink/error.log',
      out_file: '/var/log/marketlink/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      autorestart: true,
      watch: false,
    },
  ],
};
