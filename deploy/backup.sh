#!/bin/bash
#
# Daily database backup with weekly and monthly retention.
#
# Install on the droplet as /etc/cron.daily/movie-bot-backup (see README).
# Kept in the repository rather than only on the server, so rebuilding the
# droplet does not lose it — which is how the first version was nearly lost.
#
# Backups land on the same droplet as the database. That protects against a bad
# migration or a mistaken /delete; it does NOT protect against losing the
# droplet. Copy them off the server for that.

set -euo pipefail

BACKUP_DIR=${BACKUP_DIR:-/opt/movie-bot/backups}
CONTAINER=${CONTAINER:-movie-bot-postgres}
DB_USER=${DB_USER:-movie_bot}
DB_NAME=${DB_NAME:-movie_bot}

DAILY_DAYS=14
WEEKLY_DAYS=56   # 8 weeks
MONTHLY_DAYS=366 # 12 months

# A valid gzipped dump of even an empty schema is comfortably larger than this.
# An empty gzip stream is 20 bytes, which is exactly what a failed dump used to
# leave behind.
MIN_BYTES=200

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly"

today=$(date +%F)
target="$BACKUP_DIR/daily/$today.sql.gz"

# Written to a temporary file first: a failure part-way through must never
# overwrite yesterday's good backup with a truncated one.
tmp=$(mktemp "$BACKUP_DIR/.tmp.XXXXXX")
trap 'rm -f "$tmp"' EXIT

# `pipefail` is the point of using bash here. Without it the pipeline reports
# gzip's exit status, so a failed pg_dump would look like a successful backup.
docker exec "$CONTAINER" pg_dump -U "$DB_USER" "$DB_NAME" | gzip >"$tmp"

size=$(wc -c <"$tmp")
if [ "$size" -lt "$MIN_BYTES" ]; then
  echo "movie-bot-backup: dump is only ${size} bytes — refusing to keep it" >&2
  exit 1
fi

mv "$tmp" "$target"
trap - EXIT

# The first backup of each ISO week and each month is promoted and then kept for
# longer. Testing for the file rather than for "is it Sunday" means a run missed
# on the boundary day does not lose the whole week.
week="$BACKUP_DIR/weekly/$(date +%G-W%V).sql.gz"
[ -f "$week" ] || cp "$target" "$week"

month="$BACKUP_DIR/monthly/$(date +%Y-%m).sql.gz"
[ -f "$month" ] || cp "$target" "$month"

find "$BACKUP_DIR/daily" -name '*.sql.gz' -mtime "+$DAILY_DAYS" -delete
find "$BACKUP_DIR/weekly" -name '*.sql.gz' -mtime "+$WEEKLY_DAYS" -delete
find "$BACKUP_DIR/monthly" -name '*.sql.gz' -mtime "+$MONTHLY_DAYS" -delete
