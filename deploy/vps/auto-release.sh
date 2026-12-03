#!/usr/bin/env bash
# Automatic production release. Run every couple of minutes by walkflow-autorelease.timer (systemd) on the VPS.
# It is PULL-based: the server fetches from GitHub itself with a READ-ONLY deploy key, so GitHub holds no key, token or
# open door into the server.
#
# A commit on `master` is released only when ALL of these hold:
#   1. it is newer than (a descendant of) the commit that is live now;
#   2. it is not the commit that already failed a release (a failed commit is not retried until a newer one lands);
#   3. release.sh's own checks pass on this server (check.sh: install, lint, build, type check, tests).
# The release itself is release.sh: checks, capped build, health wait, live smoke test, automatic rollback.
# release.sh takes the shared lock, so this can never overlap with a manual release or with itself.
#
# Records: $BASE/auto-release/deployed-commit.txt (exact full commit now live) and $LOG (one line per decision).
# Never logs secrets: it handles only commit ids and release.sh's own output.
set -uo pipefail
BASE="${WF_BASE:-/opt/walkflow-web}"
RELEASE="${WF_RELEASE:-$BASE/release.sh}"
LOG="${WF_LOG:-/var/log/walkflow-deploy.log}"
SRC="$BASE/src"
STATE="$BASE/auto-release"
mkdir -p "$STATE"

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG"; }
# Log a "waiting/blocked" reason once per commit+reason instead of every tick.
note() { [ "$(cat "$STATE/last-note" 2>/dev/null)" = "$1" ] || { log "$1"; printf '%s' "$1" > "$STATE/last-note"; }; }

git -C "$SRC" fetch --quiet origin '+refs/heads/master:refs/remotes/origin/master' || { note "fetch from GitHub failed; will retry"; exit 0; }
HEAD_SHA=$(git -C "$SRC" rev-parse origin/master) || exit 0
LIVE=$(cut -d' ' -f1 "$STATE/deployed-commit.txt" 2>/dev/null || true)
[ "$HEAD_SHA" = "$LIVE" ] && exit 0
[ "$HEAD_SHA" = "$(cat "$STATE/failed-commit" 2>/dev/null || true)" ] && exit 0

if [ -z "$LIVE" ]; then note "no recorded live commit; run install-auto-release.sh first. Doing nothing."; exit 0; fi
if ! git -C "$SRC" merge-base --is-ancestor "$LIVE" "$HEAD_SHA" 2>/dev/null; then
  note "master ${HEAD_SHA:0:7} is not a descendant of live ${LIVE:0:7}; refusing to release automatically"; exit 0
fi

log "releasing ${HEAD_SHA:0:7} (live is ${LIVE:0:7})"
OUT=$("$RELEASE" production "$HEAD_SHA" 2>&1); RC=$?
printf '%s\n' "$OUT" | sed 's/^/    | /' >> "$LOG"
if [ "$RC" = 75 ]; then note "another release is running; will retry"; exit 0; fi
if printf '%s' "$OUT" | grep -q '^RESULT: PASS'; then
  printf '%s %s auto\n' "$HEAD_SHA" "$(date -u +%FT%TZ)" > "$STATE/deployed-commit.txt"
  rm -f "$STATE/failed-commit" "$STATE/last-note"
  log "LIVE: $HEAD_SHA"
else
  printf '%s' "$HEAD_SHA" > "$STATE/failed-commit"
  log "RELEASE FAILED for ${HEAD_SHA:0:7} (nothing new was kept live; live is still ${LIVE:0:7}). Not retrying this commit."
fi
exit 0
