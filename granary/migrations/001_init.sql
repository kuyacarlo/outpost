-- Granary schema v1

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text UNIQUE NOT NULL,
    password_hash text NOT NULL,
    display_name  text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orgs (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL,
    slug       text UNIQUE NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
    org_id  uuid REFERENCES orgs(id) ON DELETE CASCADE,
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    role    text NOT NULL CHECK (role IN ('owner', 'member', 'viewer')),
    PRIMARY KEY (org_id, user_id)
);

-- Datasets ---------------------------------------------------------------

CREATE TABLE datasets (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id      uuid NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    name        text NOT NULL,
    slug        text NOT NULL,
    description text NOT NULL DEFAULT '',
    visibility  text NOT NULL DEFAULT 'private'
                CHECK (visibility IN ('private', 'org', 'public')),
    latest_seq  int NOT NULL DEFAULT 0,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (org_id, slug)
);

CREATE TABLE dataset_versions (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_id       uuid NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    seq              int NOT NULL,
    message          text NOT NULL,
    author_id        uuid REFERENCES users(id),
    manifest_hash    text NOT NULL,          -- CAS blob of Manifest JSON
    parent_version_id uuid REFERENCES dataset_versions(id),
    produced_by_run_id uuid,                 -- set when a pipeline writes it
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (dataset_id, seq)
);

-- Jobs / runners ----------------------------------------------------------

CREATE TABLE runners (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash text NOT NULL,
    labels     text[] NOT NULL DEFAULT '{}',
    slots      int NOT NULL DEFAULT 1,
    last_seen  timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jobs (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind            text NOT NULL CHECK (kind IN ('pipeline', 'notebook')),
    ref             text NOT NULL,           -- CAS blob hash (pipeline yaml / ipynb)
    labels          text[] NOT NULL DEFAULT '{}',
    idempotency_key text NOT NULL UNIQUE,
    status          text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','claimed','running',
                                      'success','failed','canceled')),
    runner_id       uuid REFERENCES runners(id),
    pipeline_id     uuid,
    created_at      timestamptz NOT NULL DEFAULT now(),
    claimed_at      timestamptz,
    finished_at     timestamptz
);
CREATE INDEX idx_jobs_status ON jobs (status);
CREATE INDEX idx_jobs_claimed_at ON jobs (claimed_at);
