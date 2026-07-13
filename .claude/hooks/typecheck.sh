#!/usr/bin/env bash
# PostToolUse (Edit|Write): mark the touched project (for tests-on-finish) and
# typecheck it when a TypeScript file changed. Exit 2 surfaces type errors to
# Claude (the edit itself already happened; this just reports).
set -uo pipefail

root="${CLAUDE_PROJECT_DIR:-.}"
file="$(cat | jq -r '.tool_input.file_path // empty')"
[ -z "$file" ] && exit 0

# Which project does this file belong to?
case "$file" in
  */backend/*|backend/*) proj="backend" ;;
  */frontend/*|frontend/*) proj="frontend" ;;
  *) exit 0 ;;
esac

# Record that this project changed this turn.
mkdir -p "$root/.claude/.hookstate"
touch "$root/.claude/.hookstate/$proj"

# Typecheck backend TS edits only. The frontend's `tsc --noEmit` pulls in
# generated `.next/types`, which can be stale right after a page is added or
# removed and produce spurious errors — so frontend relies on tests-on-finish
# and the production build instead. (Frontend is still marked touched above.)
[ "$proj" = "backend" ] || exit 0
case "$file" in
  *.ts|*.tsx) ;;
  *) exit 0 ;;
esac

out="$(cd "$root/$proj" && npm run --silent typecheck 2>&1)" && exit 0

echo "TypeScript errors in $proj after editing $(basename "$file"):" >&2
echo "$out" >&2
exit 2
