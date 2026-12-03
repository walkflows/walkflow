# Step 0: release the blog and the admin dashboard on admin.walkflow.tech

Updated 3 December 2026 to include Prompt 6. **So far only Parts A, C (server and GitHub deploy key) and D (DNS) have changed anything outside this PC and the branch. Supabase is unchanged.**
The uncommitted new-project cards are NOT part of this release.

"VPS" = the Hostinger browser terminal. No secret is ever pasted into chat. We go one part at a time.

## Where we are
| Part | What | Where | State |
|---|---|---|---|
| A | Pause automatic releases | VPS | **Done** (`inactive`) |
| B | Server release check, deploy-key support; commit and push the branch | PC, GitHub | **Done** (`ec5dc5b`; `master` unchanged) |
| C | Read-only deploy key | VPS, GitHub | **Done** |
| D | DNS record for `admin.walkflow.tech` | Hostinger | **Done** (resolves to `195.35.24.35`; no AAAA, no CAA) |
| E | Dashboard code changes for the new address; test, commit, push | PC, GitHub | **Done** (`57889b2`; `master` unchanged) |
| F | Settings (env values) | VPS | **Done** (checked; backups `.bak-step0`; no service-role key) |
| G | Sign-in addresses | Supabase dashboard | **Done** (confirmed by owner) |
| H | Install new scripts, release to staging, test | VPS | **Done** (`b1598df`, all checks passed, blog refresh confirmed, no log errors) |
| I | Caddy: new admin address, certificate, redirect, upload limit (one script) | VPS | **Done** (PASS; backup `/root/migration-backups/20261203-163329-before-admin-subdomain`) |
| J | Pull request, merge, release production, test live | GitHub, VPS | **Released** (`5423325`, PR #44). Live sign-in, publishing, likes and comments work. Telegram alert fixed (invisible character in the server secret). Follow-up: alert failure logging and page cache folder, staging first |
| K | Turn automatic releases back on | VPS | Needs your OK |

## C. Read-only deploy key
The private half is created on the VPS and never leaves it. It can only read this one repository.
```
install -d -m 700 /opt/walkflow-web/ssh
ssh-keygen -t ed25519 -N "" -C "walkflow-vps-readonly" -f /opt/walkflow-web/ssh/deploy_key
cat /opt/walkflow-web/ssh/deploy_key.pub
```
GitHub (walkflows): repository `walkflow` > Settings > Deploy keys > Add deploy key. Title `Hostinger VPS (read only)`, paste the
`.pub` line, leave **Allow write access unticked**.

Pin GitHub's identity, then check it:
```
ssh-keyscan -t ed25519 github.com > /opt/walkflow-web/ssh/known_hosts
ssh-keygen -lf /opt/walkflow-web/ssh/known_hosts
```
It must show `SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU` (compare with GitHub's published SSH key fingerprints). Stop if not.

Switch the server's copy to the key and test it, also inside the same sandbox the timer uses:
```
git -C /opt/walkflow-web/src config core.sshCommand "ssh -i /opt/walkflow-web/ssh/deploy_key -o IdentitiesOnly=yes -o UserKnownHostsFile=/opt/walkflow-web/ssh/known_hosts -o StrictHostKeyChecking=yes"
git -C /opt/walkflow-web/src remote set-url origin git@github.com:walkflows/walkflow.git
git -C /opt/walkflow-web/src fetch origin && echo FETCH_OK
systemd-run --wait --pipe --quiet --collect -p ProtectHome=yes -p PrivateTmp=yes -p NoNewPrivileges=yes -p Environment=HOME=/tmp git -C /opt/walkflow-web/src fetch origin && echo SANDBOX_FETCH_OK
```
Undo: `git -C /opt/walkflow-web/src remote set-url origin https://github.com/walkflows/walkflow.git`

Making the repository private is NOT part of Step 0.

## D. DNS record (Hostinger hPanel > Domains > walkflow.tech > DNS records > Add record)
| Type | Name | Points to | TTL |
|---|---|---|---|
| A | `admin` | `195.35.24.35` | 300 |

`195.35.24.35` is what `walkflow.tech` resolves to today; check it matches the `@` A record you see in the panel. Add no AAAA record
(the main domain has none). Change no other record. If the panel shows CAA records, they must allow `letsencrypt.org`.

Check from the PC after a few minutes (PowerShell): `Resolve-DnsName admin.walkflow.tech -Type A`

The record must exist before Part I, or no certificate can be issued. Note: certificates are listed in public logs, so the address
itself is not a secret. The sign-in is what protects it.

## E. Dashboard code changes (PC)
| Change | Detail |
|---|---|
| New server setting `ADMIN_SITE_URL` | Used for the sign-in email link, the redirects after sign-in and the "review comment" link in the Telegram alert. Unset = same as the site, so localhost works as now |
| Login cookie | Sent only to `admin.walkflow.tech` (no `Domain` attribute), `HttpOnly`, `Secure` (on the live site), `SameSite=Lax`, `Path=/`, expires after 7 days without use. Signing out still deletes it at once |
| Links from the dashboard to public pages | Plain links, so they open on `walkflow.tech` |
| Live smoke test in `release.sh` | Production: admin checks run against `admin.walkflow.tech`, plus the redirect, the `noindex` header and the public-page redirect |
| Caddy script | `apply-admin-subdomain.sh` replaces `apply-admin-upload.sh` |
| Docs and examples | `.env.example`, `web.env.example`, `admin-dashboard.md`, `vps-deployment.md` |

Dashboard paths stay `/admin/...` (for example `https://admin.walkflow.tech/admin/blog`). Opening `https://admin.walkflow.tech` goes there.
You get the test results and approve before the commit and push.

## F. Settings on the VPS
Back up first (the copies stay readable by root only):
```
cp -p /opt/walkflow-web/build.env /opt/walkflow-web/build.env.bak-step0
cp -p /opt/walkflow-web/production/web.env /opt/walkflow-web/production/web.env.bak-step0
cp -p /opt/walkflow-web/staging/web.env /opt/walkflow-web/staging/web.env.bak-step0
```
Add these with `nano <file>` (no quotes, no spaces around `=`). Existing lines stay.

| Name | `build.env` | `production/web.env` | `staging/web.env` | Where the value comes from |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | yes | yes | Supabase project "WALKFLOW WEBSITE": only `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | yes | yes | Same project, the public (anon) key |
| `ADMIN_EMAIL` | no | yes | yes | Your admin sign-in address |
| `NEXT_PUBLIC_SITE_URL` | no | `https://walkflow.tech` | `https://100.65.217.96` | Typed as shown |
| `ADMIN_SITE_URL` | no | `https://admin.walkflow.tech` | `https://100.65.217.96` | Typed as shown |
| `N8N_COMMENT_WEBHOOK_URL` | no | yes | leave empty | n8n, blog comment workflow, Production URL |
| `N8N_COMMENT_SECRET` | no | yes | leave empty | The value in the n8n Header Auth credential that workflow uses |

`build.env` also keeps its existing `NEXT_PUBLIC_WHATSAPP_URL`. **Never add `SUPABASE_SERVICE_ROLE_KEY` anywhere on the server.**

Check what is set, showing names only:
```
for f in /opt/walkflow-web/build.env /opt/walkflow-web/production/web.env /opt/walkflow-web/staging/web.env; do echo "== $f"; awk -F= '/^[A-Z0-9_]+=/{print $1, (length($0)>length($1)+1?"set":"EMPTY")}' "$f"; done
```

## G. Supabase (Authentication > URL Configuration)
| Setting | Value |
|---|---|
| Site URL | `https://admin.walkflow.tech` |
| Redirect URL, live | `https://admin.walkflow.tech/admin/auth/callback` |
| Redirect URL, staging (remove after Part J) | `https://100.65.217.96/admin/auth/callback` |
| Redirect URL, localhost | `http://localhost:3000/admin/auth/callback` |

Remove any `walkflow.tech/admin/...` redirect URL. No database changes: `0005` to `0008` are already applied. Staging and production use
the same database.

## H. Install the new scripts and test on staging
```
cd /opt/walkflow-web && for f in build.sh release.sh auto-release.sh; do cp -p $f $f.bak-step0; done
git -C /opt/walkflow-web/src fetch -q origin
for f in check.sh build.sh release.sh auto-release.sh apply-admin-subdomain.sh; do git -C /opt/walkflow-web/src show origin/site-update-dec-2026:deploy/vps/$f > /opt/walkflow-web/$f.new && bash -n /opt/walkflow-web/$f.new && chmod 755 /opt/walkflow-web/$f.new && mv /opt/walkflow-web/$f.new /opt/walkflow-web/$f; done
/opt/walkflow-web/release.sh staging site-update-dec-2026
```
Expected: `RESULT: PASS`. With Tailscale on, open `https://100.65.217.96/blog`, sign in at `/admin`, publish, edit and unpublish a
temporary post, then delete it. Then:
```
docker logs --since 30m walkflow-web-staging-web-1 2>&1 | grep -iE "EROFS|read-only|error" | tail -n 20
```
Staging cannot test the new address or the redirect (it is reached by IP). Those are tested live in Parts I and J.

**Found 3 December:** signing in cannot work on staging. Cloudflare, in front of Supabase, answers 403 when the sign-in return address
is a bare IP number; domain and localhost addresses pass. Decided: no sign-in on staging. Instead publish a test post from localhost
(same database) and check that staging's `/blog` refreshes (up to 5 minutes), then test the real sign-in live in Part J.

## I. Caddy (one script, run once)
New block, added to `/etc/caddy/Caddyfile`:
```
admin.walkflow.tech {
	header {
		-Server
		X-Robots-Tag "noindex, nofollow, noarchive"
	}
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
			header_up X-WF-Client-IP {remote_host}
			header_up -X-Forwarded-For
			header_up -X-Real-IP
		}
	}
}
```
Two lines of rules added inside the existing `walkflow.tech` block (its 1 MB limit stays; the bigger upload limit lives only on the
admin address):
```
	@admin path /admin /admin/*
	redir @admin https://admin.walkflow.tech{uri} 302
	@adminapi path /api/admin/*
	respond @adminapi 404
```
- **SSL:** Caddy requests and renews the Let's Encrypt certificate by itself and redirects HTTP to HTTPS. No file or key to manage.
- **Redirect code:** 302 (temporary), so browsers do not remember it if we ever undo it.
- **Safety:** the script first checks the DNS record, backs up the Caddyfile, runs `caddy validate`, reloads, waits for the certificate,
  checks the website, the redirect, the `noindex` header and n8n, and restores the backup by itself if anything fails. The `www`,
  staging and n8n blocks are not touched.

```
/opt/walkflow-web/apply-admin-subdomain.sh --show
/opt/walkflow-web/apply-admin-subdomain.sh
```
`--show` only prints the current `walkflow.tech` block. This runs before Part J; until then the admin address answers "not found",
which loses nothing because the dashboard is not live yet.

## Noindex (three layers)
1. Every dashboard page says `noindex` itself (already built).
2. The website sends `X-Robots-Tag: noindex` on `/admin` and `/api/admin` (already built).
3. Caddy sends the same header on everything on `admin.walkflow.tech` and serves a `robots.txt` that disallows all.
The dashboard is not in the sitemap, and analytics, chat and pop-up do not load on it.

## J. Production
1. Read the new blog paragraph on the privacy page (it goes live now). Any post already marked Published will be visible.
2. Pull request from `site-update-dec-2026` into `master`; you approve the merge.
3. `/opt/walkflow-web/release.sh production master` ends with `RESULT: PASS` (it rolls back by itself on failure).
4. Live checks: home, contact, `/blog`; `walkflow.tech/admin` lands on `admin.walkflow.tech`; sign in from your email (open the link in
   the same browser); temporary post with an image over 1 MB, publish, see it on `walkflow.tech`, comment (Telegram alert arrives with
   the admin link), approve, unpublish, delete; sign out.
5. Remove the staging redirect URL in Supabase.
6. Undo: `/opt/walkflow-web/rollback.sh production`. Caddy and the `.bak-step0` setting files can be restored separately.

## K. Turn automatic releases back on
```
printf '%s %s manual\n' "$(git -C /opt/walkflow-web/src rev-parse origin/master)" "$(date -u +%FT%TZ)" > /opt/walkflow-web/auto-release/deployed-commit.txt
systemctl enable --now walkflow-autorelease.timer
tail -n 5 /var/log/walkflow-deploy.log
```

## Release check (built in Part B)
The VPS runs `npm ci`, lint, build, type check and five tests itself, in a capped container with no settings, before every release.
It no longer reads the "Vercel" status. GitHub's own rule still requires "Vercel" to merge into `master`.

## Tested so far (PC only)
Clean copy of the pushed commits plus the Part E changes (no new project cards): lint, type check, build and 105 tests pass.
Local build with database settings: signed-out `/admin` and the sign-in callback redirect to `https://admin.walkflow.tech/...`,
`noindex` header present, blog loads, signed-out upload refused (401). Cookie settings checked. Release decision test 12/12.
Dry run of the Caddy script on the repository copy gives the expected file. **Not yet tested:** `check.sh` in Docker on Linux, Caddy
itself (the script runs `caddy validate` on the server and checks every rule after applying, restoring the backup on failure),
a real sign-in with the new cookie settings (staging), and blog page refreshing inside the read-only container (staging).
