#!/bin/bash
# Weekly automatic backup of the PRODUCTION database (read-only on the database), run by launchd (see docs/OWNER_ROUTINES.md).
# The connection string is read from your Mac's Keychain (item "assembly-production-db"); it is never written to a file or a log.
# Each run: backup -> verify -> keep the newest 8 automatic backups -> a macOS notification only if something went wrong.
set -u
ROOT="$HOME/newApp1/assembly"
LOG="$HOME/Library/Logs/assembly-backup.log"
export PATH="$HOME/.local/node/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export PG_BIN="${PG_BIN:-/Applications/Postgres.app/Contents/Versions/latest/bin}"
SERVICE="assembly-production-db"
KEEP=8

notify() { /usr/bin/osascript -e "display notification \"$1\" with title \"Assembly backup\"" >/dev/null 2>&1; }
fail() { echo "FAILED: $1"; notify "Backup FAILED: $1 (see ~/Library/Logs/assembly-backup.log)"; exit 1; }

mkdir -p "$(dirname "$LOG")"
exec >>"$LOG" 2>&1
echo; echo "=== $(date '+%Y-%m-%d %H:%M:%S') weekly backup ==="

DATABASE_URL="$(/usr/bin/security find-generic-password -s "$SERVICE" -w 2>/dev/null)" || fail "no connection string in the Keychain (item $SERVICE)"
[ -n "$DATABASE_URL" ] || fail "the stored connection string is empty"
export DATABASE_URL
[ -x "$PG_BIN/pg_dump" ] || fail "pg_dump not found in $PG_BIN"
cd "$ROOT" || fail "project folder not found"

OUT="$(node scripts/backup/backup.mjs --env production --files 2>&1)"; CODE=$?
echo "$OUT" | sed -E 's#(postgres(ql)?://)[^ ]+#\1[hidden]#g'
[ $CODE -eq 0 ] || fail "the backup command stopped (exit $CODE)"
DIR="$(echo "$OUT" | sed -n 's/^Writing to \(backups\/production-[^ ]*\) .*/\1/p' | head -1)"
[ -n "$DIR" ] && [ -f "$DIR/manifest.json" ] || fail "could not find the new backup folder"

VOUT="$(node scripts/backup/verify.mjs "$DIR" 2>&1)"; VCODE=$?
echo "$VOUT" | tail -15
if [ $VCODE -ne 0 ] || echo "$VOUT" | grep -q "^FAIL"; then fail "the new backup did not pass the check ($DIR)"; fi
touch "$DIR/.auto-weekly"
echo "OK: $DIR"

# Keep the newest $KEEP automatic backups. Backups you took by hand (no .auto-weekly marker) are never touched.
ls -1dt backups/production-*/ 2>/dev/null | while read -r d; do [ -f "${d}.auto-weekly" ] && echo "$d"; done | tail -n +$((KEEP + 1)) | while read -r old; do
  case "$old" in backups/production-*/) rm -rf -- "$old" && echo "removed old automatic backup $old";; esac
done
echo "done"
