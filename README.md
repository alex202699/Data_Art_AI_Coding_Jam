# Ticket Tracker

A Kanban-style ticket tracker built as a three-tier application:

- **Frontend** — Next.js (App Router, TypeScript) single-page app — [frontend/](frontend/)
- **Backend** — Node.js + Express REST API (TypeScript, raw SQL, no ORM) — [backend/](backend/)
- **Database** — PostgreSQL 16 (containerized)

## Prerequisites

- **Docker** and **Docker Compose** — nothing else. No host-installed Node, npm, or Postgres is required to run the app.
- (Local development outside Docker only: Node.js 20+.)

## Configuration

Copy the example environment file and fill in real values:

```bash
cp .env.example .env
```

`.env` is gitignored — never commit real credentials or SMTP secrets. See
[.env.example](.env.example) for every variable (database, SMTP, auth secret,
service ports, API URL).

## Run

From the repository root:

```bash
docker compose up --build
```

This starts three services:

| Service    | URL / Port            | Notes                                     |
| ---------- | --------------------- | ----------------------------------------- |
| `db`       | internal only         | Postgres 16; data in the `db_data` volume |
| `backend`  | http://localhost:4000 | Runs migrations on startup, then listens  |
| `frontend` | http://localhost:3000 | Next.js SPA                               |

Ports follow `BACKEND_PORT` / `FRONTEND_PORT` in your `.env`.

The backend applies SQL migrations automatically on startup. A fresh database
contains **schema and migration metadata only** — no seed/sample data. Create
all data through the UI or API.

## Development

Each package can also run standalone (requires Node 20+ and a reachable Postgres):

```bash
# Backend
cd backend
npm install
npm run migrate     # apply migrations
npm run dev         # start with reload
npm test            # vitest + supertest

# Frontend
cd frontend
npm install
npm run dev         # start Next.js dev server
npm test            # vitest + testing-library
```

## Debugging the frontend (Playwright MCP)

A [Playwright MCP](https://github.com/microsoft/playwright-mcp) server is
configured in [.mcp.json](.mcp.json) so Claude Code can drive a real browser
against the running app — navigate screens, inspect the accessibility tree,
read console errors, and take screenshots.

1. Bring the stack up (`docker compose up --build`) so there's something at
   http://localhost:3000.
2. Start Claude Code in this repo; approve the project MCP server when prompted
   (review anytime with `/mcp`). MCP servers connect at session start, so a
   fresh session is needed after changing `.mcp.json`.
3. Ask Claude to open `http://localhost:3000` and interact with the UI.

The Chromium binary is fetched on first use (`npx playwright install chromium`
pre-warms it). It runs headless by default; add `--headed` to the server's
`args` in `.mcp.json` to watch it live.

## Project structure

Implementation is guided by three specialist agents defined in
[.claude/agents/](.claude/agents/):

- **solution-technical-architect** — owns cross-layer design and requirements compliance.
- **frontend-nextjs-specialist** — owns the Next.js SPA and auth UI.
- **backend-nodejs-specialist** — owns the Express REST API, SQL, and local auth.

The authoritative requirements spec lives in [.claude/requirements/](.claude/requirements/).
