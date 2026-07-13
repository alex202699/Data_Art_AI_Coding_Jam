-- Initial schema for the Ticketing System.
-- Fresh database contains schema + migration metadata only; NO seed data.

-- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Users: local email/password auth. Password is an Argon2id hash (never plain).
-- Email is unique case-insensitively (enforced via lower(email) index).
CREATE TABLE users (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email                  TEXT NOT NULL,
    password_hash          TEXT NOT NULL,
    email_verified         BOOLEAN NOT NULL DEFAULT FALSE,
    -- Single-use email-verification token (24h expiry). Issuing a new token
    -- invalidates prior unused ones by overwriting these columns.
    verification_token     TEXT,
    verification_expires_at TIMESTAMPTZ,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

-- Teams. Name is non-empty and unique case-insensitively.
CREATE TABLE teams (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL CHECK (length(btrim(name)) > 0),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX teams_name_lower_key ON teams (lower(name));

-- Epics belong to exactly one team, fixed at creation.
-- ON DELETE RESTRICT: a team with epics cannot be deleted (-> 409).
CREATE TABLE epics (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id     UUID NOT NULL REFERENCES teams (id) ON DELETE RESTRICT,
    title       TEXT NOT NULL CHECK (length(btrim(title)) > 0),
    description TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX epics_team_id_idx ON epics (team_id);

-- Tickets. type/state constrained via CHECK (canonical API values).
-- team RESTRICT: team with tickets cannot be deleted (-> 409).
-- epic RESTRICT: epic referenced by tickets cannot be deleted (-> 409).
-- Same-team epic constraint (epic.team must equal ticket.team) is enforced
-- server-side in the backend, since SQL FKs cannot express it directly.
CREATE TABLE tickets (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id     UUID NOT NULL REFERENCES teams (id) ON DELETE RESTRICT,
    epic_id     UUID REFERENCES epics (id) ON DELETE RESTRICT,
    type        TEXT NOT NULL CHECK (type IN ('bug', 'feature', 'fix')),
    state       TEXT NOT NULL DEFAULT 'new' CHECK (
        state IN (
            'new',
            'ready_for_implementation',
            'in_progress',
            'ready_for_acceptance',
            'done'
        )
    ),
    title       TEXT NOT NULL CHECK (length(btrim(title)) > 0),
    body        TEXT NOT NULL CHECK (length(btrim(body)) > 0),
    created_by  UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    modified_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX tickets_team_id_idx ON tickets (team_id);
CREATE INDEX tickets_epic_id_idx ON tickets (epic_id);
-- Board orders cards by most-recently-modified within a column.
CREATE INDEX tickets_team_state_modified_idx ON tickets (team_id, state, modified_at DESC);

-- Comments belong to a ticket and are deleted with it (cascade).
CREATE TABLE comments (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id  UUID NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
    author_id  UUID NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
    body       TEXT NOT NULL CHECK (length(btrim(body)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX comments_ticket_id_created_idx ON comments (ticket_id, created_at);
