#!/usr/bin/env bash
# PreToolUse (Edit|Write) guard. Blocks (exit 2):
#   A) a full Write that would clobber a real .env file
#   B) writing an obvious secret into tracked (non-.env) source
set -euo pipefail

payload="$(cat)"
tool="$(printf '%s' "$payload" | jq -r '.tool_name // empty')"
file="$(printf '%s' "$payload" | jq -r '.tool_input.file_path // empty')"
content="$(printf '%s' "$payload" | jq -r '.tool_input.content // .tool_input.new_string // empty')"

[ -z "$file" ] && exit 0
base="$(basename "$file")"

is_env_file() {
  # Real env files (secrets live here, gitignored) — but NOT the committed example.
  case "$base" in
    .env.example) return 1 ;;
    .env|.env.*|*.env) return 0 ;;
    *) return 1 ;;
  esac
}

# Rule A: don't overwrite a live .env wholesale.
if [ "$tool" = "Write" ] && is_env_file; then
  echo "Refusing to overwrite $base wholesale. Use Edit for targeted changes so existing secrets aren't lost." >&2
  exit 2
fi

# Rule B: secret literals only belong in .env / .env.example.
if ! is_env_file && [ "$base" != ".env.example" ]; then
  if printf '%s' "$content" | grep -qE -- '-----BEGIN ([A-Z ]+ )?PRIVATE KEY-----'; then
    echo "That looks like a private key being written into $base. Keep keys in .env (gitignored), not in tracked source." >&2
    exit 2
  fi
  # NAME=value where NAME implies a secret and value is a real-looking literal.
  if printf '%s' "$content" | grep -qiE '(SECRET|PASSWORD|TOKEN|API[_-]?KEY|ACCESS[_-]?KEY)[A-Z0-9_]*[[:space:]]*[:=][[:space:]]*["'"'"']?[A-Za-z0-9/+._-]{16,}' \
     && ! printf '%s' "$content" | grep -qiE '(change_me|replace_with|your[_-]?|placeholder|example|\$\{)'; then
    echo "Looks like a real secret assigned in $base. Put it in .env (gitignored) and read it via process.env instead." >&2
    exit 2
  fi
fi

exit 0
