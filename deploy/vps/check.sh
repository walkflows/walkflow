#!/usr/bin/env bash
# Release check, run on the VPS itself: install, lint, build, type check and the offline tests for one exact commit.
#   usage: check.sh <commit-or-branch>
# Runs in a throwaway container with the same CPU/memory caps as the build, with NO website settings, NO secrets and no
# access to Docker. The tests use only local stand-ins inside the container (nothing is emailed or saved anywhere).
# Any failure exits non-zero. On success the exact commit that passed is written to $BASE/last-checked, and release.sh
# builds that commit (so a branch that moves in between cannot slip in unchecked code).
set -euo pipefail
REF="${1:?usage: check.sh <commit-or-branch>}"
BASE="${WF_BASE:-/opt/walkflow-web}"
BUILD_CPUS="${BUILD_CPUS:-1.5}"
BUILD_MEM="${BUILD_MEM:-3g}"

rm -f "$BASE/last-checked"
git -C "$BASE/src" fetch --quiet --tags origin '+refs/heads/*:refs/remotes/origin/*'
SHA=$(git -C "$BASE/src" rev-parse --verify --quiet "origin/$REF^{commit}" || git -C "$BASE/src" rev-parse --verify "$REF^{commit}")
DIR="$BASE/checks/${SHA:0:7}"
rm -rf "$DIR"; mkdir -p "$DIR"
trap 'rm -rf "$DIR"' EXIT
git -C "$BASE/src" archive "$SHA" | tar -x -C "$DIR"

echo ">> checking ${SHA:0:7} in a limited container (cpus=$BUILD_CPUS mem=$BUILD_MEM)"
docker run --rm --init --cpus="$BUILD_CPUS" --memory="$BUILD_MEM" --memory-swap="$BUILD_MEM" --pids-limit=512 \
  -v "$DIR:/work" -w /work \
  -e NEXT_TELEMETRY_DISABLED=1 -e CI=1 -e NODE_OPTIONS=--max-old-space-size=2048 \
  node:24-bookworm-slim sh -c '
    step() {
      name=$1; shift
      if timeout 600 "$@" > /tmp/step.log 2>&1; then echo "  ok   $name"
      else echo "  FAIL $name"; tail -n 40 /tmp/step.log; exit 1; fi
    }
    step "install" npm ci --ignore-scripts --no-audit --no-fund
    step "lint" npm run lint
    step "build" npm run build
    step "type check" npm run typecheck
    for t in blog enquiry free-check security selfhost; do step "test $t" node "scripts/test-$t.mjs"; done
  '
printf '%s\n' "$SHA" > "$BASE/last-checked"
echo ">> checks passed for ${SHA:0:7}"
