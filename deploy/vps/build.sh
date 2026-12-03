#!/usr/bin/env bash
# Build a WALKFLOW website image on the VPS from an exact Git commit, without starving n8n.
#   usage: build.sh <commit-or-branch>      e.g. build.sh master   or   build.sh e5a6728
# The heavy step (npm ci + next build) runs in a throwaway container with hard CPU/memory caps, so
# an out-of-memory condition kills only that container, never n8n. The final image only copies the
# standalone output (no source, no dev dependencies, no secrets) and is tagged walkflow-web:<short-sha>.
set -euo pipefail
REF="${1:?usage: build.sh <commit-or-branch>}"
BASE=/opt/walkflow-web
REPO=git@github.com:walkflows/walkflow.git
# Read-only deploy key (kept outside /root because the automatic release runs with ProtectHome=yes).
SSH_CMD="ssh -i $BASE/ssh/deploy_key -o IdentitiesOnly=yes -o UserKnownHostsFile=$BASE/ssh/known_hosts -o StrictHostKeyChecking=yes"
BUILD_CPUS="${BUILD_CPUS:-1.5}"
BUILD_MEM="${BUILD_MEM:-3g}"

mkdir -p "$BASE/src" "$BASE/builds"
[ -d "$BASE/src/.git" ] || git -c core.sshCommand="$SSH_CMD" clone --quiet -c core.sshCommand="$SSH_CMD" "$REPO" "$BASE/src"
git -C "$BASE/src" fetch --quiet --tags origin '+refs/heads/*:refs/remotes/origin/*'
SHA=$(git -C "$BASE/src" rev-parse --verify --quiet "origin/$REF^{commit}" || git -C "$BASE/src" rev-parse --verify "$REF^{commit}")
SHORT=${SHA:0:7}
DIR="$BASE/builds/$SHORT"
echo ">> building $SHORT ($REF)"
rm -rf "$DIR"; mkdir -p "$DIR/src"
git -C "$BASE/src" archive "$SHA" | tar -x -C "$DIR/src"

# Public build-time values only (NEXT_PUBLIC_*). Secrets are never needed to build.
# The Supabase address and anon key are public by design (the anon key can only do what Row Level Security allows).
# The address is needed at build time because it is written into the Content-Security-Policy (blog images).
WHATSAPP=""
SUPABASE_URL=""
SUPABASE_ANON=""
[ -f "$BASE/build.env" ] && WHATSAPP=$(grep -E '^NEXT_PUBLIC_WHATSAPP_URL=' "$BASE/build.env" | cut -d= -f2- || true)
[ -f "$BASE/build.env" ] && SUPABASE_URL=$(grep -E '^NEXT_PUBLIC_SUPABASE_URL=' "$BASE/build.env" | cut -d= -f2- || true)
[ -f "$BASE/build.env" ] && SUPABASE_ANON=$(grep -E '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "$BASE/build.env" | cut -d= -f2- || true)

echo ">> compiling in a limited container (cpus=$BUILD_CPUS mem=$BUILD_MEM)"
docker run --rm --cpus="$BUILD_CPUS" --memory="$BUILD_MEM" --memory-swap="$BUILD_MEM" --pids-limit=512 \
  -v "$DIR/src:/work" -w /work \
  -e BUILD_STANDALONE=1 -e NEXT_TELEMETRY_DISABLED=1 -e CI=1 \
  -e NODE_OPTIONS=--max-old-space-size=2048 \
  -e NEXT_PUBLIC_WHATSAPP_URL="$WHATSAPP" \
  -e NEXT_PUBLIC_SUPABASE_URL="$SUPABASE_URL" \
  -e NEXT_PUBLIC_SUPABASE_ANON_KEY="$SUPABASE_ANON" \
  node:24-bookworm-slim sh -c 'npm ci --ignore-scripts --no-audit --no-fund && npm run build'

mkdir -p "$DIR/ctx/dist"
cp -r "$DIR/src/.next/standalone" "$DIR/ctx/dist/standalone"
cp -r "$DIR/src/.next/static" "$DIR/ctx/dist/static"
cp -r "$DIR/src/public" "$DIR/ctx/dist/public"
cp "$DIR/src/deploy/vps/Dockerfile.runtime" "$DIR/ctx/Dockerfile"

echo ">> building runtime image walkflow-web:$SHORT"
docker build --quiet --build-arg GIT_COMMIT="$SHA" -t "walkflow-web:$SHORT" "$DIR/ctx"
# Free disk: keep only the small image, drop source and node_modules.
rm -rf "$DIR/src" "$DIR/ctx"
echo "$SHORT" > "$BASE/last-built"
echo ">> done: walkflow-web:$SHORT ($(docker image inspect -f '{{.Size}}' "walkflow-web:$SHORT" | awk '{printf "%.0f MB", $1/1048576}'))"
