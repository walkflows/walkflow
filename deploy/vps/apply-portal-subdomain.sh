#!/usr/bin/env bash
# One-time Caddy change for the client portal on portal.walkflow.tech:
#   - adds the portal.walkflow.tech block (Caddy gets its certificate itself)
#   - on walkflow.tech: /portal redirects to the portal address
# The www, admin, staging and n8n blocks are not touched.
# Safe by design: checks DNS first, backs up the Caddyfile, validates before applying, reloads gracefully (n8n keeps
# running), checks the result, and restores the backup by itself if anything is wrong.
#   usage (on the VPS):  apply-portal-subdomain.sh --show    only prints the current walkflow.tech and portal blocks (changes nothing)
#                        apply-portal-subdomain.sh           applies the change
set -uo pipefail
CF="${WF_CADDYFILE:-/etc/caddy/Caddyfile}"
NEW="${WF_NEW:-/tmp/Caddyfile.portal}"

if [ "${1:-}" = "--show" ]; then awk '/^(portal\.)?walkflow\.tech \{/{p=1} p{print} p && /^\}/{p=0}' "$CF"; exit 0; fi

if [ -z "${WF_DRY_RUN:-}" ]; then
  main=$(getent ahostsv4 walkflow.tech | awk 'NR==1{print $1}')
  por=$(getent ahostsv4 portal.walkflow.tech | awk 'NR==1{print $1}')
  if [ -z "$por" ] || [ "$por" != "$main" ]; then
    echo "FAIL: portal.walkflow.tech resolves to '${por:-nothing}', walkflow.tech to '$main'. Add the DNS record first. Nothing changed."; exit 1
  fi
fi

# Keep this block identical to the portal block in Caddyfile.production.proposed.
PORTAL_BLOCK=$(cat <<'CADDY'
# The client portal. Only portal addresses are served here; public pages are sent back to walkflow.tech.
# apply-portal-subdomain.sh appends this block to the live Caddyfile. Caddy gets and renews its certificate itself.
portal.walkflow.tech {
	header {
		-Server
		X-Robots-Tag "noindex, nofollow, noarchive"
	}
	request_body {
		max_size 1MB
	}
	route {
		@hugebody header_regexp Content-Length ^[0-9]{7,}$
		respond @hugebody 413
		@robots path /robots.txt
		respond @robots "User-agent: *
Disallow: /
" 200
		@root path /
		redir @root /portal 302
		@public not path /portal /portal/* /_next/* *.ico *.png *.svg *.jpg *.jpeg *.webp *.woff2 *.webmanifest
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

CF="$CF" NEW="$NEW" PORTAL_BLOCK="$PORTAL_BLOCK" python3 - <<'PY'
import os, sys
s = open(os.environ['CF']).read()
if '\nportal.walkflow.tech {' in '\n' + s:
    print('Nothing to do: the portal.walkflow.tech block is already there.'); sys.exit(3)
start = ('\n' + s).find('\nwalkflow.tech {\n')
if start < 0:
    print('FAIL: no "walkflow.tech {" block found; nothing changed'); sys.exit(1)
end = s.find('\n}', start)
block = s[start:end]
anchor = '\theader -Server\n'
if block.count(anchor) != 1 or '/portal' in block:
    print('FAIL: the walkflow.tech block is not as expected; nothing changed. Run with --show and compare.'); sys.exit(1)
rules = ('\t@portal path /portal /portal/*\n'
         '\tredir @portal https://portal.walkflow.tech{uri} 302\n')
s = s[:start] + block.replace(anchor, anchor + rules) + s[end:]
open(os.environ['NEW'], 'w', newline='\n').write(s.rstrip('\n') + '\n\n' + os.environ['PORTAL_BLOCK'].rstrip('\n') + '\n')
PY
rc=$?
[ "$rc" = 3 ] && exit 0
[ "$rc" = 0 ] || exit 1
[ -n "${WF_DRY_RUN:-}" ] && { echo "dry run: new file written to $NEW"; exit 0; }

caddy validate --config "$NEW" --adapter caddyfile >/dev/null 2>&1 || { echo "FAIL: new config does not validate; nothing changed"; caddy validate --config "$NEW" --adapter caddyfile 2>&1 | tail -n 5; exit 1; }
B=/root/migration-backups/$(date -u +%Y%m%d-%H%M%S)-before-portal-subdomain; mkdir -p "$B"; cp -a "$CF" "$B/Caddyfile"
cp "$NEW" "$CF"; systemctl reload caddy; sleep 3

R=(--resolve walkflow.tech:443:127.0.0.1 --resolve portal.walkflow.tech:443:127.0.0.1)
echo ">> waiting for the certificate (up to 2 minutes)"
for _ in $(seq 1 40); do curl -s -m 5 -o /dev/null "${R[@]}" https://portal.walkflow.tech/robots.txt && break; sleep 3; done

fail=0
chk() { if [ "$2" = "$3" ]; then echo "  ok   $1"; else echo "  FAIL $1 (got '$3', expected '$2')"; fail=1; fi; }
get() { curl -s -m 20 -o /dev/null "${R[@]}" -w '%{http_code}' "$1"; }
loc() { curl -s -m 20 -o /dev/null "${R[@]}" -w '%{http_code} %{redirect_url}' "$1"; }
post() { head -c 2000000 /dev/zero | curl -s -m 30 -o /dev/null "${R[@]}" -w '%{http_code}' -X POST -H 'Content-Type: application/octet-stream' --data-binary @- "$1"; }
chk "home page"                            200 "$(get https://walkflow.tech/)"
chk "contact page"                         200 "$(get https://walkflow.tech/contact)"
chk "walkflow.tech/portal redirects"       "302 https://portal.walkflow.tech/portal/login?x=1" "$(loc 'https://walkflow.tech/portal/login?x=1')"
chk "admin address still redirects"        "302 https://admin.walkflow.tech/admin/blog" "$(loc https://walkflow.tech/admin/blog)"
chk "portal certificate and robots.txt"    200 "$(get https://portal.walkflow.tech/robots.txt)"
chk "portal start page"                    "302 https://portal.walkflow.tech/portal" "$(loc https://portal.walkflow.tech/)"
chk "public page sent back"                "302 https://walkflow.tech/contact" "$(loc https://portal.walkflow.tech/contact)"
chk "portal address says noindex"          1 "$(curl -s -m 20 -D - -o /dev/null "${R[@]}" https://portal.walkflow.tech/robots.txt | grep -ci '^x-robots-tag: *noindex')"
chk "2 MB to the enquiry address refused"  413 "$(post https://walkflow.tech/api/enquiry)"
chk "2 MB to the portal refused"           413 "$(post https://portal.walkflow.tech/portal/login)"
# Signed out, the website redirects to its own sign-in page (307 from the app) or serves it (200): Caddy let it through.
pl=$(get https://portal.walkflow.tech/portal/login); case "$pl" in 200|404) echo "  ok   portal sign-in page reachable ($pl)";; *) echo "  FAIL portal sign-in page (got $pl)"; fail=1;; esac
chk "n8n health"                           200 "$(curl -s -m 20 -o /dev/null -w '%{http_code}' https://n8n.walkflow.tech/healthz)"
chk "caddy active"                         active "$(systemctl is-active caddy)"
if [ "$fail" != 0 ]; then echo "== rolling back the Caddyfile"; cp -a "$B/Caddyfile" "$CF"; systemctl reload caddy; echo "RESULT: FAIL - restored the previous config ($B)"; exit 1; fi
echo "RESULT: PASS - portal.walkflow.tech is set up (backup: $B/Caddyfile)"
