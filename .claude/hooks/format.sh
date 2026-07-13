#!/usr/bin/env bash
# PostToolUse (Edit|Write): format the edited file with Prettier.
# Never blocks — formatting problems must not interrupt the workflow.
set -uo pipefail

file="$(cat | jq -r '.tool_input.file_path // empty')"
[ -z "$file" ] && exit 0
[ -f "$file" ] || exit 0

case "$file" in
  *.ts|*.tsx|*.js|*.jsx|*.json|*.css|*.md)
    cd "${CLAUDE_PROJECT_DIR:-.}"
    npx --no-install prettier --write "$file" >/dev/null 2>&1 || true
    ;;
esac
exit 0
