#!/usr/bin/env bash
# ONE-TIME setup of the nightly database backup. Safe to run again (it asks for the details again).
# Run as root in the Hostinger browser terminal:
#   git -C /opt/walkflow-web/src fetch -q origin && bash <(git -C /opt/walkflow-web/src show origin/master:deploy/vps/install-backup.sh)
# The details come from Supabase > the WALKFLOW WEBSITE project > Connect > "Session pooler".
# It does not touch n8n, Caddy or the website.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }
SRC=/opt/walkflow-web/src
get() { git -C "$SRC" show "origin/master:deploy/vps/$1"; }

read -rp "Host (ends in pooler.supabase.com): " H
read -rp "User (looks like postgres.abc123): " U
read -rsp "Database password (nothing will be shown): " P; echo
[ -n "$H" ] && [ -n "$U" ] && [ -n "$P" ] || { echo "All three are needed. Nothing was changed."; exit 1; }
( umask 077; printf 'PGHOST=%s\nPGPORT=5432\nPGUSER=%s\nPGPASSWORD=%s\nPGDATABASE=postgres\nPGSSLMODE=require\n' "$H" "$U" "$P" > /etc/walkflow-backup.env )
chmod 600 /etc/walkflow-backup.env
unset P

get backup.sh > /opt/walkflow-web/backup.sh.new && bash -n /opt/walkflow-web/backup.sh.new && mv /opt/walkflow-web/backup.sh.new /opt/walkflow-web/backup.sh
chmod 755 /opt/walkflow-web/backup.sh
get walkflow-backup.service > /etc/systemd/system/walkflow-backup.service
get walkflow-backup.timer > /etc/systemd/system/walkflow-backup.timer
systemctl daemon-reload

echo ">> making the first backup now (the first run downloads a small tool, so allow a minute)"
/opt/walkflow-web/backup.sh
systemctl enable --now walkflow-backup.timer
echo "DONE. A backup now runs every night."
