#!/usr/bin/env bash
# Local test of auto-release.sh's decisions, with a fake origin repo and a stub release.sh.
# Needs: bash, git.   Run:  bash deploy/vps/tests/auto-release.test.sh
# (The checks themselves run inside release.sh; a failed check is the stub's "fail" case.)
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export WF_BASE="$T/base" WF_LOG="$T/deploy.log" WF_RELEASE="$T/release-stub.sh"
mkdir -p "$WF_BASE"

git init -q --bare "$T/origin.git"
git clone -q "$T/origin.git" "$T/work" 2>/dev/null
cd "$T/work" && git config user.email t@t && git config user.name t && git checkout -q -b master
commit() { echo "$1" > f; git add f; git commit -q -m "$1"; git push -q origin master 2>/dev/null; git rev-parse HEAD; }
A=$(commit a)
git clone -q "$T/origin.git" "$WF_BASE/src"
mkdir -p "$WF_BASE/auto-release"; echo "$A 2026-01-01T00:00:00Z install" > "$WF_BASE/auto-release/deployed-commit.txt"

cat > "$T/release-stub.sh" <<EOF
#!/usr/bin/env bash
echo "\$2" >> "$T/release-calls"
case "\$(cat "$T/release-mode")" in
  pass) echo "RESULT: PASS - stub"; exit 0 ;;
  fail) echo "RESULT: FAIL - checks failed, nothing was built or deployed"; exit 1 ;;
  busy) echo "RESULT: BUSY"; exit 75 ;;
esac
EOF
chmod +x "$T/release-stub.sh"; touch "$T/release-calls"
calls() { wc -l < "$T/release-calls" | tr -d ' '; }
live() { cut -d' ' -f1 "$WF_BASE/auto-release/deployed-commit.txt"; }
fails=0
expect() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (got '$3', expected '$2')"; fails=1; fi; }
run() { bash "$HERE/../auto-release.sh"; }

run; expect "nothing new: no release" 0 "$(calls)"

B=$(commit b); echo busy > "$T/release-mode"; run
expect "busy: release attempted once" 1 "$(calls)"; expect "busy: live unchanged" "$A" "$(live)"
echo pass > "$T/release-mode"; run
expect "new commit: released that exact commit" "$B" "$(tail -1 "$T/release-calls")"; expect "live commit recorded" "$B" "$(live)"
run; expect "already live: no repeat" 2 "$(calls)"

C=$(commit c); echo fail > "$T/release-mode"; run
expect "failed checks: attempted" 3 "$(calls)"; expect "failed checks: live unchanged" "$B" "$(live)"
run; expect "failed commit not retried" 3 "$(calls)"
D=$(commit d); echo pass > "$T/release-mode"; run
expect "newer commit after a failure is released" "$D" "$(live)"

git reset -q --hard "$A"; echo rewrite > f; git commit -qam rewrite; git push -q -f origin master 2>/dev/null
run
expect "history rewritten (not a descendant): refused" "$D" "$(live)"
grep -q "not a descendant" "$WF_LOG" && echo "ok   refusal logged" || { echo "FAIL refusal not logged"; fails=1; }

[ -n "${DEBUG:-}" ] && cat "$WF_LOG" >&2
[ "$fails" = 0 ] && echo "ALL PASSED" || { echo "SOME FAILED"; exit 1; }
