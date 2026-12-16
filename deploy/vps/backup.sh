#!/usr/bin/env bash
# Nightly copy of the WALKFLOW database (the "public" schema: CRM, client portal records, blog, demos).
# Run by walkflow-backup.timer. Keeps 30 days in /var/backups/walkflow, readable by root only.
# The connection details live in /etc/walkflow-backup.env (written by install-backup.sh); they are never printed.
# NOT included: uploaded blog images (Supabase Storage) and portal sign-in accounts (they are recreated on invite).
set -euo pipefail
umask 077
ENVFILE=/etc/walkflow-backup.env
DIR=/var/backups/walkflow
IMAGE=postgres:17-alpine
[ -f "$ENVFILE" ] || { echo "FAIL: $ENVFILE is missing. Run install-backup.sh."; exit 1; }
mkdir -p "$DIR"; chmod 700 "$DIR"
NAME="walkflow-$(date -u +%Y%m%d-%H%M%S).dump"
pg() { docker run --rm -i --env-file "$ENVFILE" "$IMAGE" "$@"; }

trap 'rm -f "$DIR/$NAME.part"' EXIT
pg pg_dump --format=custom --no-owner --schema=public > "$DIR/$NAME.part"
# A copy only counts if it can be read back and holds the leads table.
docker run --rm -i "$IMAGE" pg_restore --list < "$DIR/$NAME.part" | grep -q "TABLE DATA public crm_leads " || { echo "FAIL: the copy does not look complete"; exit 1; }
mv "$DIR/$NAME.part" "$DIR/$NAME"
find "$DIR" -name 'walkflow-*.dump' -mtime +30 -delete
# Tells the CRM the backup ran, so it can alert you on Telegram if it ever stops.
pg psql -q -v ON_ERROR_STOP=1 -c "update public.crm_settings set value = to_jsonb(now()) where key = 'last_backup_at'"
echo "OK: $DIR/$NAME ($(du -h "$DIR/$NAME" | cut -f1)); $(ls "$DIR"/walkflow-*.dump | wc -l) copies kept"
