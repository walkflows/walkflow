#!/usr/bin/env bash
# One-time Caddy change for the dashboard on admin.walkflow.tech:
#   - adds the admin.walkflow.tech block (Caddy gets its certificate itself; uploads up to 6 MB on the upload address only)
#   - on walkflow.tech: /admin redirects to the admin address, /api/admin answers 404
# The www, staging and n8n blocks are not touched.
# Safe by design: checks DNS first, backs up the Caddyfile, validates before applying, reloads gracefully (n8n keeps
# running), checks the result, and restores the backup by itself if anything is wrong.
#   usage (on the VPS):  apply-admin-subdomain.sh --show    only prints the current walkflow.tech blocks (changes nothing)
#                        apply-admin-subdomain.sh           applies the change
set -uo pipefail
CF="${WF_CADDYFILE:-/etc/caddy/Caddyfile}"
NEW="${WF_NEW:-/tmp/Caddyfile.admin}"

if [ "${1:-}" = "--show" ]; then awk '/^(admin\.)?walkflow\.tech \{/{p=1} p{print} p && /^\}/{p=0}' "$CF"; exit 0; fi

if [ -z "${WF_DRY_RUN:-}" ]; then
  main=$(getent ahostsv4 walkflow.tech | awk 'NR==1{print $1}')
  adm=$(getent ahostsv4 admin.walkflow.tech | awk 'NR==1{print $1}')
  if [ -z "$adm" ] || [ "$adm" != "$main" ]; then
    echo "FAIL: admin.walkflow.tech resolves to '${adm:-nothing}', walkflow.tech to '$main'. Add the DNS record first. Nothing changed."; exit 1
  fi
fi

# Keep this block identical to the admin block in Caddyfile.production.proposed.
ADMIN_BLOCK=$(cat <<'CADDY'
# The private dashboard. Only dashboard addresses are served here; public pages are sent back to walkflow.tech.
# apply-admin-subdomain.sh appends this block to the live Caddyfile. Caddy gets and renews its certificate itself.
admin.walkflow.tech {
	header {
		-Server
		X-Robots-Tag "noindex, nofollow, noarchive"
	}
	# The signed-in admin's image upload may be up to 6 MB (the app limits images to 5 MB); everything else 1 MB.
	@normal not path /api/admin/upload
	@upload path /api/admin/upload
	request_body @normal {
		max_size 1MB
	}
	request_body @upload {
		max_size 6MB
	}
	route {
		@hugebody {
			not path /api/admin/upload
			header_regexp Content-Length ^[0-9]{7,}$
		}
		respond @hugebody 413
		@robots path /robots.txt
		respond @robots "User-agent: *
Disallow: /
" 200
		@root path /
		redir @root /admin 302
		@public not path /admin /admin/* /api/admin/* /_next/* *.ico *.png *.svg *.jpg *.jpeg *.webp *.woff2 *.webmanifest
		redir @public https://walkflow.tech{uri} 302
		reverse_proxy 127.0.0.1:3101 {
			# Overwrite (never append) with the real connecting address; the app trusts only this header.
			header_up X-WF-Client-IP {remote_host}
			header_up -X-Forwarded-For
			header_up -X-Real-IP
		}
	}
}
CADDY
)

CF="$CF" NEW="$NEW" ADMIN_BLOCK="$ADMIN_BLOCK" python3 - <<'PY'
import os, sys
s = open(os.environ['CF']).read()
if '\nadmin.walkflow.tech {' in '\n' + s:
    print('Nothing to do: the admin.walkflow.tech block is already there.'); sys.exit(3)
start = ('\n' + s).find('\nwalkflow.tech {\n')
if start < 0:
    print('FAIL: no "walkflow.tech {" block found; nothing changed'); sys.exit(1)
end = s.find('\n}', start)
block = s[start:end]
anchor = '\theader -Server\n'
if block.count(anchor) != 1 or '/admin' in block:
    print('FAIL: the walkflow.tech block is not as expected; nothing changed. Run with --show and compare.'); sys.exit(1)
rules = ('\t@admin path /admin /admin/*\n'
         '\tredir @admin https://admin.walkflow.tech{uri} 302\n'
         '\t@adminapi path /api/admin/*\n'
         '\trespond @adminapi 404\n')
s = s[:start] + block.replace(anchor, anchor + rules) + s[end:]
open(os.environ['NEW'], 'w', newline='\n').write(s.rstrip('\n') + '\n\n' + os.environ['ADMIN_BLOCK'].rstrip('\n') + '\n')
PY
rc=$?
[ "$rc" = 3 ] && exit 0
[ "$rc" = 0 ] || exit 1
[ -n "${WF_DRY_RUN:-}" ] && { echo "dry run: new file written to $NEW"; exit 0; }

caddy validate --config "$NEW" --adapter caddyfile >/dev/null 2>&1 || { echo "FAIL: new config does not validate; nothing changed"; caddy validate --config "$NEW" --adapter caddyfile 2>&1 | tail -n 5; exit 1; }
B=/root/migration-backups/$(date -u +%Y%m%d-%H%M%S)-before-admin-subdomain; mkdir -p "$B"; cp -a "$CF" "$B/Caddyfile"
cp "$NEW" "$CF"; systemctl reload caddy; sleep 3

R=(--resolve walkflow.tech:443:127.0.0.1 --resolve admin.walkflow.tech:443:127.0.0.1)
echo ">> waiting for the certificate (up to 2 minutes)"
for _ in $(seq 1 40); do curl -s -m 5 -o /dev/null "${R[@]}" https://admin.walkflow.tech/robots.txt && break; sleep 3; done

fail=0
chk() { if [ "$2" = "$3" ]; then echo "  ok   $1"; else echo "  FAIL $1 (got '$3', expected '$2')"; fail=1; fi; }
get() { curl -s -m 20 -o /dev/null "${R[@]}" -w '%{http_code}' "$1"; }
loc() { curl -s -m 20 -o /dev/null "${R[@]}" -w '%{http_code} %{redirect_url}' "$1"; }
post() { head -c 2000000 /dev/zero | curl -s -m 30 -o /dev/null "${R[@]}" -w '%{http_code}' -X POST -H 'Content-Type: application/octet-stream' --data-binary @- "$1"; }
chk "home page"                            200 "$(get https://walkflow.tech/)"
chk "contact page"                         200 "$(get https://walkflow.tech/contact)"
chk "walkflow.tech/admin redirects"        "302 https://admin.walkflow.tech/admin/blog?x=1" "$(loc 'https://walkflow.tech/admin/blog?x=1')"
chk "admin upload closed on walkflow.tech" 404 "$(get https://walkflow.tech/api/admin/upload)"
chk "admin certificate and robots.txt"     200 "$(get https://admin.walkflow.tech/robots.txt)"
chk "admin start page"                     "302 https://admin.walkflow.tech/admin" "$(loc https://admin.walkflow.tech/)"
chk "public page sent back"                "302 https://walkflow.tech/contact" "$(loc https://admin.walkflow.tech/contact)"
chk "admin address says noindex"           1 "$(curl -s -m 20 -D - -o /dev/null "${R[@]}" https://admin.walkflow.tech/robots.txt | grep -ci '^x-robots-tag: *noindex')"
chk "2 MB to the enquiry address refused"  413 "$(post https://walkflow.tech/api/enquiry)"
# Signed out, the website itself answers "401 not signed in" (404 until the dashboard is released): Caddy let it through.
up=$(post https://admin.walkflow.tech/api/admin/upload); case "$up" in 401|404) echo "  ok   2 MB reaches the upload address ($up)";; *) echo "  FAIL upload address (got $up)"; fail=1;; esac
chk "2 MB elsewhere on admin refused"      413 "$(post https://admin.walkflow.tech/admin/login)"
chk "n8n health"                           200 "$(curl -s -m 20 -o /dev/null -w '%{http_code}' https://n8n.walkflow.tech/healthz)"
chk "caddy active"                         active "$(systemctl is-active caddy)"
if [ "$fail" != 0 ]; then echo "== rolling back the Caddyfile"; cp -a "$B/Caddyfile" "$CF"; systemctl reload caddy; echo "RESULT: FAIL - restored the previous config ($B)"; exit 1; fi
echo "RESULT: PASS - admin.walkflow.tech is set up (backup: $B/Caddyfile)"
