#!/usr/bin/env bash
# Raise Caddy's request-size limit to 6 MB for the admin image upload ONLY (/api/admin/upload); everything else on
# walkflow.tech stays at 1 MB. The www, staging and n8n blocks are not touched.
# Safe by design: backs up the Caddyfile, validates before applying, reloads gracefully (n8n keeps running), checks the
# result, and restores the backup by itself if anything is wrong.
#   usage (on the VPS):  apply-admin-upload.sh --show    only prints the current walkflow.tech block (changes nothing)
#                        apply-admin-upload.sh           applies the change
set -uo pipefail
CF="${WF_CADDYFILE:-/etc/caddy/Caddyfile}"
NEW=/tmp/Caddyfile.upload

if [ "${1:-}" = "--show" ]; then awk '/^walkflow\.tech \{/{p=1} p{print} p && /^\}/{exit}' "$CF"; exit 0; fi

CF="$CF" NEW="$NEW" python3 - <<'PY'
import os, sys
s = open(os.environ['CF']).read()
start = ('\n' + s).find('\nwalkflow.tech {\n')
if start < 0:
    print('FAIL: no "walkflow.tech {" block found; nothing changed'); sys.exit(1)
end = s.find('\n}', start)
block = s[start:end]
if '/api/admin/upload' in block:
    print('Nothing to do: the upload limit is already there.'); sys.exit(3)
old = ('\t@hugebody header_regexp Content-Length ^[0-9]{7,}$\n'
       '\trespond @hugebody 413\n'
       '\trequest_body {\n'
       '\t\tmax_size 1MB\n'
       '\t}\n')
new = ('\t@normal not path /api/admin/upload\n'
       '\t@upload path /api/admin/upload\n'
       '\t@hugebody {\n'
       '\t\tnot path /api/admin/upload\n'
       '\t\theader_regexp Content-Length ^[0-9]{7,}$\n'
       '\t}\n'
       '\trespond @hugebody 413\n'
       '\trequest_body @normal {\n'
       '\t\tmax_size 1MB\n'
       '\t}\n'
       '\trequest_body @upload {\n'
       '\t\tmax_size 6MB\n'
       '\t}\n')
if block.count(old) != 1:
    print('FAIL: the walkflow.tech block is not as expected; nothing changed. Run with --show and compare.'); sys.exit(1)
open(os.environ['NEW'], 'w').write(s[:start] + block.replace(old, new) + s[end:])
PY
rc=$?
[ "$rc" = 3 ] && exit 0
[ "$rc" = 0 ] || exit 1
[ -n "${WF_DRY_RUN:-}" ] && { echo "dry run: new file written to $NEW"; exit 0; }

caddy validate --config "$NEW" --adapter caddyfile >/dev/null 2>&1 || { echo "FAIL: new config does not validate; nothing changed"; exit 1; }
B=/root/migration-backups/$(date -u +%Y%m%d-%H%M%S)-before-admin-upload; mkdir -p "$B"; cp -a "$CF" "$B/Caddyfile"
cp "$NEW" "$CF"; systemctl reload caddy; sleep 3

fail=0
chk() { if [ "$2" = "$3" ]; then echo "  ok   $1"; else echo "  FAIL $1 (got '$3', expected '$2')"; fail=1; fi; }
R="--resolve walkflow.tech:443:127.0.0.1"
post() { head -c 2000000 /dev/zero | curl -s -m 30 -o /dev/null $R -w '%{http_code}' -X POST -H 'Content-Type: application/octet-stream' --data-binary @- "https://walkflow.tech$1"; }
chk "home page"    200 "$(curl -s -m 20 -o /dev/null $R -w '%{http_code}' https://walkflow.tech/)"
chk "contact page" 200 "$(curl -s -m 20 -o /dev/null $R -w '%{http_code}' https://walkflow.tech/contact)"
chk "2 MB to the enquiry address still refused" 413 "$(post /api/enquiry)"
# Signed out, so the website itself answers "401 not signed in" (or 404 before the blog is released): Caddy let it through.
up=$(post /api/admin/upload); case "$up" in 401|404) echo "  ok   2 MB reaches the upload address ($up)";; *) echo "  FAIL upload address (got $up)"; fail=1;; esac
chk "n8n health"   200 "$(curl -s -m 20 -o /dev/null -w '%{http_code}' https://n8n.walkflow.tech/healthz)"
chk "caddy active" active "$(systemctl is-active caddy)"
if [ "$fail" != 0 ]; then echo "== rolling back the Caddyfile"; cp -a "$B/Caddyfile" "$CF"; systemctl reload caddy; echo "RESULT: FAIL - restored the previous config ($B)"; exit 1; fi
echo "RESULT: PASS - admin uploads up to 6 MB are allowed (backup: $B/Caddyfile)"
