#!/usr/bin/env bash
# Stop hook: run tests for whichever projects changed this turn, then clear the
# markers. Exit 2 nudges Claude to fix failures before finishing.
set -uo pipefail

root="${CLAUDE_PROJECT_DIR:-.}"
state="$root/.claude/.hookstate"

# Loop guard: if we already re-entered because of this hook, allow the stop.
active="$(cat | jq -r '.stop_hook_active // false')"
[ "$active" = "true" ] && exit 0

failed=""
for proj in backend frontend; do
  [ -f "$state/$proj" ] || continue
  rm -f "$state/$proj"
  if ! out="$(cd "$root/$proj" && npm test --silent 2>&1)"; then
    failed="$failed\n\n=== $proj tests FAILED ===\n$out"
  fi
done

if [ -n "$failed" ]; then
  printf 'Tests failed for changed project(s). Fix before finishing:%b\n' "$failed" >&2
  exit 2
fi
exit 0
