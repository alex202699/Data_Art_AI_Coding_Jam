---
name: dev-stack
description: Run, rebuild, health-check, and troubleshoot the Ticket Tracker Docker Compose stack (backend, frontend, Postgres, Mailpit, pgAdmin). Use when asked to start/restart the app, check service health, inspect the database, reset data, or diagnose why a tier isn't responding.
---

# Operate the dev stack

The whole app runs via Docker Compose from the repo root — no host runtimes needed. Services: `db` (Postgres 16), `backend` (Express, `:4000`), `frontend` (Next.js, `:3000`), `mailpit` (`:8025`), `pgadmin` (`:5050`).

## Start / rebuild

```bash
[ -f .env ] || cp .env.example .env      # first run only
docker compose up --build -d             # build + start everything
docker compose ps                        # wait for db "healthy", others "Up"
```

Rebuild one service after code changes: `docker compose up --build -d backend` (or `frontend`).

## Health checks

```bash
curl -s -o /dev/null -w "backend  %{http_code}\n" http://localhost:4000/health
curl -s -o /dev/null -w "frontend %{http_code}\n" http://localhost:3000
curl -s -o /dev/null -w "mailpit  %{http_code}\n" http://localhost:8025/api/v1/messages
curl -s -o /dev/null -w "pgadmin  %{http_code}\n" http://localhost:5050
```

All should be `200`. Backend `/health` also pings the DB. URLs: app http://localhost:3000, Mailpit inbox http://localhost:8025, pgAdmin http://localhost:5050.

## Logs / DB / tests

```bash
docker compose logs backend | tail -30          # backend logs migrations then "listening"
docker compose exec db psql -U ticketing -d ticketing -c "\dt"   # inspect schema/data
(cd backend && npm test) ; (cd frontend && npm test)             # per-project tests
```

## Reset

```bash
docker compose down          # stop, keep the db_data volume
docker compose down -v       # stop AND wipe the database (fresh, schema-only on next up)
```

## Debugging the UI (Playwright MCP)

A Playwright MCP server is configured in `.mcp.json` (project scope). With the stack up, use it to drive a real browser against http://localhost:3000 — navigate, click, read the accessibility tree, capture console errors, and screenshot. MCP servers connect at **session start**, so it's unavailable in the session where `.mcp.json` was created/changed; a fresh session picks it up (approve the project server when prompted, or review with `/mcp`). Chromium is pre-installed in the Playwright cache; the server runs headless unless `--headed` is added to its `args`.

## Gotchas

- **`NEXT_PUBLIC_API_URL` is inlined at build time** (a Docker **build arg**, wired in `docker-compose.yml`). Changing it in `.env` requires `docker compose up --build -d frontend` — a plain restart won't pick it up. Symptom of a stale/empty value: the browser POSTs to `localhost:3000/...` and 404s instead of `:4000`.
- Backend **auto-runs SQL migrations** on startup (`src/db/migrate.ts`); a fresh DB has **schema + migration metadata only, no seed data**.
- `db` is internal-only (not published); backend reaches it as host `db` over the compose network. pgAdmin has the server pre-registered; the DB password prompt is `POSTGRES_PASSWORD` from `.env`.
- Mailpit traps all outgoing mail (no real send) — use it to read verification emails locally.
