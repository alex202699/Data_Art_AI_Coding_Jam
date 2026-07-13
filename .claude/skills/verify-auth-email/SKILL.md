---
name: verify-auth-email
description: End-to-end regression check of the Ticket Tracker auth + email-verification flow (signup, validation, Mailpit token, verify, single-use, login, session, logout) against the running stack. Use after changing anything in auth (routes, middleware, mailer, users data-access) to confirm the flow still works.
---

# Verify the auth + email flow

Drives the real backend (`:4000`) and Mailpit (`:8025`). The stack must be running (see the `dev-stack` skill). Use a **unique email per run** so re-runs don't hit the duplicate check — e.g. derive one from a timestamp passed in, since the sandbox can't call `date`.

## Sequence (expected status in parens)

```bash
API=http://localhost:4000
EMAIL="verify+RUN_ID@example.com"   # substitute a unique RUN_ID
PW="password123"

# 1. signup (201)
curl -s -o /dev/null -w "signup %{http_code}\n" -X POST $API/auth/signup \
  -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}"

# 2. short password (400)  &  3. duplicate email (409)
curl -s -o /dev/null -w "short %{http_code}\n" -X POST $API/auth/signup \
  -H 'Content-Type: application/json' -d "{\"email\":\"x@example.com\",\"password\":\"short\"}"
curl -s -o /dev/null -w "dup %{http_code}\n" -X POST $API/auth/signup \
  -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}"

# 4. login before verify (403, code email_not_verified)
curl -s -w "\nprelogin %{http_code}\n" -X POST $API/auth/login \
  -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}"

# 5. pull the verification token from Mailpit (latest message for this address)
MID=$(curl -s "http://localhost:8025/api/v1/messages" | python3 -c "import sys,json;print(json.load(sys.stdin)['messages'][0]['ID'])")
TOKEN=$(curl -s "http://localhost:8025/api/v1/message/$MID" | python3 -c "import sys,json,re;d=json.load(sys.stdin);t=d.get('Text','')+d.get('HTML','');m=re.search(r'token=([a-f0-9]+)',t);print(m.group(1) if m else '')")

# 6. verify (200)  &  7. reuse same token (400, single-use)
curl -s -w "\nverify %{http_code}\n" "$API/auth/verify?token=$TOKEN"
curl -s -w "\nreuse %{http_code}\n"  "$API/auth/verify?token=$TOKEN"

# 8. login after verify (200 + httpOnly token cookie)
curl -s -c /tmp/va.txt -o /dev/null -w "login %{http_code}\n" -X POST $API/auth/login \
  -H 'Content-Type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"$PW\"}"
grep -q token /tmp/va.txt && echo "cookie set"

# 9. /auth/me with cookie (200)  &  10. logout (204)
curl -s -b /tmp/va.txt -w "\nme %{http_code}\n" $API/auth/me
curl -s -b /tmp/va.txt -o /dev/null -w "logout %{http_code}\n" -X POST $API/auth/logout
```

## Expected results

signup 201 · short 400 · dup 409 · prelogin 403 (`code:"email_not_verified"`) · verify 200 (`status:"verified"`) · reuse 400 (`status:"invalid"`) · login 200 (`user` + httpOnly cookie) · me 200 (user) · logout 204.

## Optional DB assertions

```bash
docker compose exec -T db psql -U ticketing -d ticketing -c \
 "SELECT email_verified, left(password_hash,10) hash, verification_token IS NULL cleared FROM users WHERE email='$EMAIL';"
```

Expect `email_verified=t`, `hash=$argon2id$`, `cleared=t` (token consumed).
