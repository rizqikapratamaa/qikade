#!/bin/sh
# Back up Qikade: a consistent SQLite snapshot (.backup) plus data/saves, uploaded to an rclone
# remote under a dated folder. Keeps the newest $BACKUP_KEEP dated copies (default 14).
# ROMs, BIOS files and cover art are excluded unless --include-roms is given.
#
# Usage:  deploy/backup.sh [--include-roms]
# Config: reads ../.env (relative to this script) for RCLONE_REMOTE and BACKUP_KEEP;
#         QIKADE_DATA overrides the data directory (default: <repo>/data).
# Needs:  sqlite3, rclone (configured remote), tar.
# Cron (daily 03:30):
#   30 3 * * * /opt/qikade/deploy/backup.sh >> /var/log/qikade-backup.log 2>&1
set -eu

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"
if [ -f "$REPO/.env" ]; then
  # Only pick the two keys we need; do not execute the file.
  RCLONE_REMOTE="${RCLONE_REMOTE:-$(sed -n 's/^RCLONE_REMOTE=//p' "$REPO/.env" | tail -n1)}"
  BACKUP_KEEP="${BACKUP_KEEP:-$(sed -n 's/^BACKUP_KEEP=//p' "$REPO/.env" | tail -n1)}"
fi
DATA="${QIKADE_DATA:-$REPO/data}"
KEEP="${BACKUP_KEEP:-14}"
INCLUDE_ROMS=0
[ "${1:-}" = "--include-roms" ] && INCLUDE_ROMS=1

[ -n "${RCLONE_REMOTE:-}" ] || { echo "RCLONE_REMOTE is not set (e.g. RCLONE_REMOTE=b2:qikade-backups)" >&2; exit 1; }
case "$KEEP" in '' | *[!0-9]*) echo "BACKUP_KEEP must be a number" >&2; exit 1 ;; esac
[ "$KEEP" -ge 1 ] || { echo "BACKUP_KEEP must be >= 1" >&2; exit 1; }
for tool in sqlite3 rclone tar; do
  command -v "$tool" >/dev/null 2>&1 || { echo "missing required tool: $tool" >&2; exit 1; }
done
[ -f "$DATA/qikade.db" ] || { echo "no database at $DATA/qikade.db" >&2; exit 1; }

STAMP="$(date -u +%Y-%m-%d)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT INT TERM

# Online, consistent snapshot even while the app is writing (WAL mode).
sqlite3 "$DATA/qikade.db" ".backup '$WORK/qikade.db'"
# Self-contained single file (no -wal/-shm), then verify it.
sqlite3 "$WORK/qikade.db" "PRAGMA journal_mode=DELETE; PRAGMA integrity_check;" | grep -qx ok || { echo "snapshot failed integrity_check" >&2; exit 1; }
rm -f "$WORK/qikade.db-shm" "$WORK/qikade.db-wal" # stale index files; the db file is now self-contained

tar -C "$DATA" -czf "$WORK/saves.tar.gz" saves
if [ "$INCLUDE_ROMS" = 1 ]; then
  for d in roms bios covers; do
    [ -d "$DATA/$d" ] && tar -C "$DATA" -cf "$WORK/$d.tar" "$d"
  done
fi

DEST="${RCLONE_REMOTE%/}/$STAMP"
rclone copy "$WORK" "$DEST"
echo "uploaded backup to $DEST"

# Retention: dated folders sort lexically; delete all but the newest $KEEP.
rclone lsf --dirs-only "${RCLONE_REMOTE%/}" \
  | sed 's#/$##' \
  | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' \
  | sort \
  | awk -v keep="$KEEP" '{ d[NR] = $0 } END { for (i = 1; i <= NR - keep; i++) print d[i] }' \
  | while read -r old; do
      echo "pruning $old"
      rclone purge "${RCLONE_REMOTE%/}/$old"
    done
