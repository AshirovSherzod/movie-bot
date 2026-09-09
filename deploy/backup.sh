#!/bin/bash
#
# Weekly database backup, delivered to the superadmin over Telegram.
#
# Install on the droplet as /etc/cron.daily/movie-bot-backup (see README).
# Kept in the repository rather than only on the server, so rebuilding the
# droplet does not lose it — which is how the first version was nearly lost.
#
# It is installed daily but only backs up once a week. Running daily is what
# makes it recoverable: if the server is off on Monday, or Telegram is
# unreachable, the next day picks the week up. A weekly cron entry would have
# meant one bad Monday costs the whole week.
#
# Backups are written to the same droplet as the database, which protects
# against a bad migration or a mistaken /delete but not against losing the
# droplet. The Telegram delivery is what covers that: Telegram keeps the file,
# so it survives the server.

set -euo pipefail

BACKUP_DIR=${BACKUP_DIR:-/opt/movie-bot/backups}
ENV_FILE=${ENV_FILE:-/opt/movie-bot/.env}
CONTAINER=${CONTAINER:-movie-bot-postgres}
DB_USER=${DB_USER:-movie_bot}
DB_NAME=${DB_NAME:-movie_bot}

WEEKLY_DAYS=56   # 8 weeks
MONTHLY_DAYS=366 # 12 months

# A valid gzipped dump of even an empty schema is comfortably larger than this.
# An empty gzip stream is 20 bytes, which is exactly what a failed dump used to
# leave behind.
MIN_BYTES=200

# Bots may upload documents up to 50 MB. Well beyond anything this database will
# produce, but a silent failure at the limit would be the worst way to find out.
MAX_TELEGRAM_BYTES=$((50 * 1024 * 1024))

mkdir -p "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly"

# ISO weeks start on Monday, so the first run of each week is Monday's.
week_id=$(date +%G-W%V)
week="$BACKUP_DIR/weekly/${week_id}.sql.gz"

if [ ! -f "$week" ]; then
  # Written to a temporary file first: a failure part-way through must never
  # overwrite last week's good backup with a truncated one.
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

  mv "$tmp" "$week"
  trap - EXIT

  # The first backup of each month is promoted and kept for a year. Testing for
  # the file rather than for "is it the 1st" means a month whose first Monday
  # falls later still gets one.
  month="$BACKUP_DIR/monthly/$(date +%Y-%m).sql.gz"
  [ -f "$month" ] || cp "$week" "$month"

  find "$BACKUP_DIR/weekly" -name '*.sql.gz' -mtime "+$WEEKLY_DAYS" -delete
  find "$BACKUP_DIR/weekly" -name '*.sent' -mtime "+$WEEKLY_DAYS" -delete
  find "$BACKUP_DIR/monthly" -name '*.sql.gz' -mtime "+$MONTHLY_DAYS" -delete
fi

# --- delivery to the superadmin ---------------------------------------------
#
# Reads only the two keys it needs rather than sourcing the file, so nothing in
# .env is ever executed as shell.
read_env() {
  [ -f "$ENV_FILE" ] || return 0
  grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '\r'
}

bot_token=$(read_env BOT_TOKEN)
superadmin=$(read_env SUPERADMIN_ID)

# Delivery is optional: a droplet without these configured still gets backups.
if [ -z "$bot_token" ] || [ -z "$superadmin" ]; then
  exit 0
fi

sent_marker="${week}.sent"
if [ -f "$sent_marker" ]; then
  exit 0
fi

week_bytes=$(wc -c <"$week")
if [ "$week_bytes" -gt "$MAX_TELEGRAM_BYTES" ]; then
  echo "movie-bot-backup: ${week_id} is ${week_bytes} bytes, over Telegram's limit" >&2
  exit 1
fi

caption="🗄 Backup ${week_id} · $(numfmt --to=iec --suffix=B "$week_bytes" 2>/dev/null || echo "${week_bytes}B")"

# Failing to deliver must not undo the backup itself, which is already safely on
# disk. The marker is only written on success, so tomorrow's run retries this
# week's file — the retry is the schedule, not a loop.
if output=$(curl -sS -f -X POST \
  "https://api.telegram.org/bot${bot_token}/sendDocument" \
  -F "chat_id=${superadmin}" \
  -F "document=@${week}" \
  -F "caption=${caption}" 2>&1); then
  touch "$sent_marker"
else
  # The token appears in the request URL, so curl's own error text can carry it
  # into the cron log. Strip it before anything is printed.
  echo "movie-bot-backup: could not send ${week_id}: ${output//${bot_token}/***}" >&2
  exit 1
fi
