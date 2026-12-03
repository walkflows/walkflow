# Step 0: release the blog and admin (PLAN, nothing applied yet)

Written 3 December 2026. Release candidate: the 5 commits on `site-update-dec-2026` (`17156b2`..`adc6e7c`) plus a new deploy commit
described in part B. The uncommitted new-project cards are NOT part of this release.

**Do not run these commands yet.** We go through them one part at a time. "VPS" = the Hostinger browser terminal.
No secret is ever pasted into chat.

## Checked so far (on the PC, clean copy of `adc6e7c`, no settings)
Lint, type check, production build, and the blog (27), enquiry (26), free-check (14), security (25) and self-hosting (13) tests all pass.
`npm audit` (live packages): 0 vulnerabilities. Not yet checked: the same tests on Linux, and blog page refreshing inside the
read-only container on the VPS. Both are proven on staging (part F).

## Order
| Part | What | Where | Needs your OK |
|---|---|---|---|
| A | Pause automatic releases | VPS | Yes |
| B | New deploy files, commit, push the branch (not `master`) | PC, GitHub | Yes (commit and push) |
| C | Read-only deploy key | VPS, GitHub | Yes |
| D | Settings (env values) | VPS | Yes |
| E | Sign-in addresses | Supabase dashboard | Yes |
| F | Install new scripts, release to staging, test | VPS | Yes |
| G | Allow 6 MB image uploads in Caddy | VPS | Yes |
| H | Pull request, merge, release production, test live | GitHub, VPS | Yes (merge and release) |
| I | Turn automatic releases back on | VPS | Yes |

## A. Pause automatic releases (first, so nothing releases half-configured)
```
systemctl disable --now walkflow-autorelease.timer
systemctl is-active walkflow-autorelease.timer
```
Expected: `inactive`. The live site is not affected.

## B. Release check: what replaces the "Vercel" check
Today the VPS releases a `master` commit only if GitHub says the "Vercel" check passed. That is read without logging in, so it stops
working if the repository becomes private, and you do not host on Vercel.

New rule: **the VPS runs the checks itself** before it releases anything.
- New `deploy/vps/check.sh`: in a throwaway container with the same CPU and memory caps and no settings or secrets:
  `npm ci`, lint, type check, build, and the five tests above.
- `release.sh` runs `check.sh` first. If anything fails: `RESULT: FAIL`, nothing is deployed. Manual releases are checked too.
- `auto-release.sh` no longer asks GitHub's API. It still refuses rewritten history and never retries a failed commit.
- `release.sh` live smoke test also checks: `/blog` loads, `/admin/login` loads, signed-out `/admin` is redirected.
- `build.sh` uses the SSH repository address.
- Update `deploy/vps/tests/auto-release.test.sh` and `docs/vps-deployment.md`.
- Expected cost: a release takes a few minutes longer (estimate, measured on staging).

No GitHub token is needed. GitHub's own rule still requires "Vercel" to merge into `master`; it stays as it is for now.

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

Making the repository private is NOT part of Step 0. It is a separate decision once this key has worked for a few releases.

## D. Settings on the VPS
Back up first (the copies stay readable by root only):
```
cp -p /opt/walkflow-web/build.env /opt/walkflow-web/build.env.bak-step0
cp -p /opt/walkflow-web/production/web.env /opt/walkflow-web/production/web.env.bak-step0
cp -p /opt/walkflow-web/staging/web.env /opt/walkflow-web/staging/web.env.bak-step0
```
Add these lines with `nano <file>` (no quotes, no spaces around `=`). Existing lines stay as they are.

| Name | `build.env` | `production/web.env` | `staging/web.env` | Where you copy the value from |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | yes | yes | Supabase project "WALKFLOW WEBSITE": only `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | yes | yes | Same project, the public (anon) key |
| `ADMIN_EMAIL` | no | yes | yes | Your admin sign-in address |
| `NEXT_PUBLIC_SITE_URL` | no | `https://walkflow.tech` | `https://100.65.217.96` | Typed as shown |
| `N8N_COMMENT_WEBHOOK_URL` | no | yes | leave empty | n8n, blog comment workflow, Production URL |
| `N8N_COMMENT_SECRET` | no | yes | leave empty | The value in the n8n Header Auth credential that workflow uses |

**Never add `SUPABASE_SERVICE_ROLE_KEY` anywhere on the server.**

Check what is set, showing names only, never values:
```
for f in /opt/walkflow-web/build.env /opt/walkflow-web/production/web.env /opt/walkflow-web/staging/web.env; do echo "== $f"; awk -F= '/^[A-Z0-9_]+=/{print $1, (length($0)>length($1)+1?"set":"EMPTY")}' "$f"; done
```
The running site reads new settings only at the next release.

## E. Supabase sign-in addresses (Authentication > URL Configuration)
- Site URL: `https://walkflow.tech`
- Redirect URLs: add `https://walkflow.tech/admin/auth/callback` and, for testing, `https://100.65.217.96/admin/auth/callback`.
  Keep the localhost one. The staging one is removed after part H.

No database changes: `0005` to `0008` are already applied to this project. Staging and production use the same database.

## F. Install the new scripts and test on staging
```
cd /opt/walkflow-web && for f in build.sh release.sh auto-release.sh; do cp -p $f $f.bak-step0; done
git -C /opt/walkflow-web/src fetch -q origin
for f in check.sh build.sh release.sh auto-release.sh apply-admin-upload.sh; do git -C /opt/walkflow-web/src show origin/site-update-dec-2026:deploy/vps/$f > /opt/walkflow-web/$f.new && bash -n /opt/walkflow-web/$f.new && chmod 755 /opt/walkflow-web/$f.new && mv /opt/walkflow-web/$f.new /opt/walkflow-web/$f; done
/opt/walkflow-web/release.sh staging site-update-dec-2026
```
Expected: `RESULT: PASS`. Then, with Tailscale on, open `https://100.65.217.96/blog`, sign in at `/admin`, and publish, edit and
unpublish a temporary post (then delete it). Staging shares the database, so a published test post is also stored for the live site,
which cannot show the blog until part H. Then:
```
docker logs --since 30m walkflow-web-staging-web-1 2>&1 | grep -iE "EROFS|read-only|error" | tail -n 20
```

## G. Larger image uploads (Caddy)
Caddy currently refuses any request over 1 MB, but the blog editor accepts images up to 5 MB. Only the upload address gets a higher cap:
```
walkflow.tech {
	header -Server
	@normal not path /api/admin/upload
	@upload path /api/admin/upload
	@hugebody {
		not path /api/admin/upload
		header_regexp Content-Length ^[0-9]{7,}$
	}
	respond @hugebody 413
	request_body @normal {
		max_size 1MB
	}
	request_body @upload {
		max_size 6MB
	}
	reverse_proxy 127.0.0.1:3101 {
		header_up X-WF-Client-IP {remote_host}
		header_up -X-Forwarded-For
		header_up -X-Real-IP
	}
}
```
Caddy also serves n8n, so this is applied by a script that backs up the file, runs `caddy validate`, reloads, checks the website and n8n,
and restores the backup by itself if anything fails. The `www`, staging and n8n blocks are not touched. First look (changes nothing),
then apply:
```
/opt/walkflow-web/apply-admin-upload.sh --show
/opt/walkflow-web/apply-admin-upload.sh
```

## H. Production
1. You read the new blog paragraph on the privacy page (it goes live with this). Any post already marked Published will be visible.
2. Pull request from `site-update-dec-2026` into `master`; you approve the merge.
3. `/opt/walkflow-web/release.sh production master` ends with `RESULT: PASS` (it rolls back by itself on failure).
4. Live checks: home, contact, `/blog`; admin sign-in from your email; temporary post with an image over 1 MB, publish, see it, comment
   (Telegram alert arrives), approve, unpublish, delete.
5. Undo: `/opt/walkflow-web/rollback.sh production`, and restore the `.bak-step0` files if a setting is the cause.

## I. Turn automatic releases back on
Record what is live, then enable the timer:
```
printf '%s %s manual\n' "$(git -C /opt/walkflow-web/src rev-parse origin/master)" "$(date -u +%FT%TZ)" > /opt/walkflow-web/auto-release/deployed-commit.txt
systemctl enable --now walkflow-autorelease.timer
tail -n 5 /var/log/walkflow-deploy.log
```
