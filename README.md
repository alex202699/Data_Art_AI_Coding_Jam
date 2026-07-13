# Ticket Tracker

A Kanban-style ticket tracker built as a three-tier application:

- **Frontend** — Next.js (App Router, TypeScript) single-page app — [frontend/](frontend/)
- **Backend** — Node.js + Express REST API (TypeScript, raw SQL, no ORM) — [backend/](backend/)
- **Database** — PostgreSQL 16 (containerized)

## Prerequisites

- **Docker** and **Docker Compose** — nothing else. No host-installed Node, npm, or Postgres is required to run the app.
- (Local development outside Docker only: Node.js 20+.)

## Quick start

From a clean checkout, at the repository root:

```bash
docker compose up --build
```

That's the only command needed. The compose file ships with local-dev defaults
for every setting, so **no `.env` is required** to run locally. When it's up:

- Open **http://localhost:3000** — the app (sign-up / login).
- Verification and password-reset emails are captured by **Mailpit** at
  **http://localhost:8025** (nothing leaves your machine locally).

To stop: `Ctrl-C`, or `docker compose down` (add `-v` to also wipe the database
volume and start fresh).

## First run — create an account

The app requires a verified email before you can use it. Locally, mail is caught
by Mailpit instead of being sent for real:

1. Go to http://localhost:3000 → **Create an account** → sign up with any email
   and an 8+ character password.
2. Open **http://localhost:8025** (Mailpit), open the "Verify your email"
   message, and click the verification link.
3. Back on the app, **log in**. You can now create teams, epics, tickets, and
   comments.
4. **Forgot a password?** Use "Forgot password?" on the login screen; the reset
   link also appears in Mailpit.

## Services & ports

`docker compose up --build` starts:

| Service    | URL / Port            | Notes                                                     |
| ---------- | --------------------- | --------------------------------------------------------- |
| `frontend` | http://localhost:3000 | Next.js SPA                                               |
| `backend`  | http://localhost:4000 | Express REST API; runs DB migrations on startup           |
| `db`       | internal only         | Postgres 16; data persists in the `db_data` volume        |
| `mailpit`  | http://localhost:8025 | Catches all outgoing email in local dev (SMTP inbox)      |
| `pgadmin`  | http://localhost:5050 | Optional Postgres admin UI (the `db` server is pre-added) |

Ports and all other settings can be overridden by creating a `.env` (see below).

The backend applies SQL migrations automatically on startup. A fresh database
contains **schema and migration metadata only** — no seed/sample data. All data
is created through the UI or API.

## Configuration (optional)

The stack runs with sensible local defaults out of the box. To override anything
(ports, database credentials, a real SMTP relay, the auth secret), copy the
example file and edit it:

```bash
cp .env.example .env
```

`.env` is gitignored — never commit real credentials or SMTP secrets. See
[.env.example](.env.example) for every variable. Notable ones:

- `JWT_SECRET` — signs session cookies. A dev default is used locally; **set a
  long random value in production.**
- `SMTP_HOST` / `SMTP_PORT` / `SMTP_FROM` — email transport. Defaults to the
  Mailpit container; point at a real relay (e.g. `relay1.dataart.com`, port 587
  with STARTTLS) for production.
- `POSTGRES_*` / `DATABASE_URL`, `BACKEND_PORT`, `FRONTEND_PORT`,
  `NEXT_PUBLIC_API_URL`.

## How it works

**Three tiers, cleanly separated.** The Next.js SPA (presentation) talks only to
the Express REST API (application logic), which is the sole owner of the
PostgreSQL database (persistence). The browser never touches the database, and
the database is never seeded — it starts empty and every record is created
through the API.

**Authentication.** Users sign up with an email + password. Passwords are hashed
with **Argon2id** (never stored in plaintext). Sign-up creates an _unverified_
account and emails a single-use verification token (24h expiry); an unverified
user cannot use the app. After verifying, login issues an **httpOnly JWT session
cookie**. All business endpoints require that cookie; only sign-up, login, email
verification, resend, and password reset are public. A password-reset flow issues
a separate single-use token (1h expiry).

**Domain model.** `Team → Epic → Ticket → Comment`. Tickets are grouped by team
and moved through a fixed five-state workflow: **New → Ready for Implementation →
In Progress → Ready for Acceptance → Done**. A ticket may optionally reference an
epic, but only one belonging to the **same team** — the backend enforces this
(a SQL foreign key can't). Referential integrity is protected: deleting a team
that still has tickets/epics, or an epic still referenced by tickets, returns
**HTTP 409** (no cascading deletes) — except a ticket, whose comments _do_
cascade-delete with it.

**The board (primary screen).** One team's tickets are laid out in five columns,
one per state, ordered by most-recently-modified within each column. Cards are
dragged between columns via native HTML5 drag-and-drop; a drop optimistically
moves the card and persists the new state, rolling back with an error if the API
rejects it. Type / epic / case-insensitive title filters combine with AND logic.
Large columns render with a lightweight custom virtualization (only on-screen
cards are in the DOM) so a board with 100+ tickets stays responsive.

**Data integrity rules.** A ticket's `modified_at` advances only when a field or
state _actually_ changes — re-saving identical values is a no-op, and adding a
comment never touches it (so it can't reorder the board). Every ticket and
comment change is recorded in an **activity history** shown on the ticket page.
All timestamps are ISO-8601 UTC.

**State management.** Server data (teams, epics, tickets, comments) is always
fetched fresh from the API and is **never** persisted in the browser — a refresh
re-loads it from the server. Only lightweight UI preferences (selected team,
board filters) are persisted client-side via redux-persist, so the browser is
never treated as the system of record.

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
