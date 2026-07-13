---
name: add-api-resource
description: Scaffold a new backend REST resource for the Ticket Tracker end-to-end — SQL migration, raw-SQL data-access module, thin Express router, and a Vitest test — following the project's no-ORM conventions. Use when adding a new persisted entity or its endpoints (e.g. teams, epics, tickets, comments).
---

# Add a backend REST resource

Build a new resource the same way `users`/auth is built. **Raw parameterized SQL only — no ORM.** Work under the direction of the `backend-nodejs-specialist` and `solution-technical-architect` agents; check `.claude/requirements/` for the entity's fields and rules first.

## 1. Migration

Add `backend/src/migrations/NNN_<name>.sql` (next number after the highest existing file). It is applied automatically on backend startup by `backend/src/db/migrate.ts` inside a transaction — **do not** add seed data.

Follow `001_init.sql`:

- UUID PK `DEFAULT gen_random_uuid()`, `created_at`/`modified_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- Enums as `CHECK (col IN ('a','b'))`, not Postgres `ENUM` types.
- Non-empty text as `CHECK (length(btrim(col)) > 0)`; case-insensitive uniqueness via `CREATE UNIQUE INDEX ... ON t (lower(col))`.
- Referential rules that must return **409**: `REFERENCES parent(id) ON DELETE RESTRICT`. Cascades (e.g. comments with a ticket): `ON DELETE CASCADE`.
- Index foreign keys and any board-ordering columns.

## 2. Data-access — `backend/src/db/<name>.ts`

Mirror `backend/src/db/users.ts`:

- Import the shared pool: `import { pool } from "./pool.js";`
- Export a row `interface` and small functions (`findAll`, `findById`, `create`, `update`, `remove`) using `pool.query<T>("... $1 ...", [args])`.
- Catch Postgres error codes and rethrow typed errors: `23505` (unique) → a `*ConflictError`; `23503` (FK violation on delete) → a `*ReferencedError` for the 409 case.
- Do multi-step invariants in one atomic SQL statement (`UPDATE ... WHERE ... RETURNING`) as `verifyByToken` does.
- **Same-team epic rule** (tickets): validate server-side that a referenced epic belongs to the ticket's team — a plain FK can't express it.
- **`modified_at`**: bump only on a real field/state change; do not bump on a no-op save or when adding a comment.

## 3. Router — `backend/src/routes/<name>.ts`

Mirror `backend/src/routes/auth.ts`:

- `export const <name>Router = Router();`
- Wrap every async handler in `asyncHandler` (`backend/src/lib/async-handler.ts`) so rejections reach the error middleware.
- Validate input at the boundary with a `zod` schema; `safeParse` → 400 on failure.
- Status codes: 400 invalid, 401 unauthed, 404 missing, 409 conflict (delete-while-referenced / duplicate). Consistent JSON shapes.
- Keep handlers thin: validate → call a `db/<name>` function → shape the response. Map the typed conflict errors from step 2 to 409.

## 4. Mount it — `backend/src/app.ts`

Add `app.use("/<name>", requireAuth, <name>Router);` in the protected section (all business endpoints require auth). Nest sub-resources like comments under their parent: `app.use("/tickets/:ticketId/comments", requireAuth, commentsRouter)` with `Router({ mergeParams: true })`.

## 5. Test — `backend/src/__tests__/<name>.test.ts`

Mirror `backend/src/__tests__/auth.test.ts`: `vi.mock("../db/<name>.js", ...)` with an in-memory store, import `createApp`, drive the CRUD + a 409 path with `supertest`. The test env already provides `JWT_SECRET` + a dummy `DATABASE_URL` (see `backend/vitest.config.ts`).

## 6. Verify

- `cd backend && npm run typecheck && npm test`.
- Apply the migration against the running DB and exercise the endpoints — use the `dev-stack` skill to bring the stack up, or `npm run migrate` locally.
