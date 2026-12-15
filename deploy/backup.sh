#!/usr/bin/env bash
# MarketLink 汇脉 · SQLite 数据库备份（V4-T9）
# 策略：每 15 天备份一次，保留近 30 天，自动清理更早备份（约保留最近 2 次）。
# crontab 示例（每月 1 号、16 号凌晨 3 点执行）：
#   0 3 1,16 * * /opt/market-link/deploy/backup.sh >> /var/log/marketlink/backup.log 2>&1
set -euo pipefail

APP_DIR="${MARKETLINK_DIR:-/opt/market-link}"
DB_FILE="$APP_DIR/server/data/market-link.db"
BACKUP_DIR="${MARKETLINK_BACKUP_DIR:-/opt/market-link-backups}"
KEEP_DAYS=30

if [ ! -f "$DB_FILE" ]; then
  echo "[backup] 数据库不存在: $DB_FILE"; exit 1
fi

mkdir -p "$BACKUP_DIR"
TS=$(date +%Y%m%d_%H%M%S)
DEST="$BACKUP_DIR/market-link-$TS.db"

# 用 sqlite3 的 .backup 在线备份（避免直接复制 WAL 状态下的数据不一致）
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_FILE" ".backup '$DEST'"
else
  # 无 sqlite3 时直接复制（需先确保无写入，简单场景可用）
  cp "$DB_FILE" "$DEST"
fi
gzip -f "$DEST"
echo "[backup] 已备份: $DEST.gz"

# 清理超过 KEEP_DAYS 天的备份
find "$BACKUP_DIR" -name 'market-link-*.db.gz' -type f -mtime +$KEEP_DAYS -print -delete
echo "[backup] 清理完成，保留近 $KEEP_DAYS 天"
