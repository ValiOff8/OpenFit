CREATE TABLE IF NOT EXISTS accounts (
    id uuid PRIMARY KEY,
    lookup text UNIQUE NOT NULL,
    generation integer NOT NULL DEFAULT 0,
    password_record text NOT NULL,
    password_wrap text NOT NULL,
    recovery_record text NOT NULL,
    recovery_wrap text NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    generation integer NOT NULL,
    purpose text NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS entries (
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    version integer NOT NULL,
    cipher text,
    PRIMARY KEY (account_id, id)
);

CREATE TABLE IF NOT EXISTS operations (
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    fingerprint text NOT NULL,
    result_version integer NOT NULL,
    PRIMARY KEY (account_id, id)
);

CREATE TABLE IF NOT EXISTS training_entries (
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    version integer NOT NULL,
    cipher text,
    PRIMARY KEY (account_id, id)
);

CREATE TABLE IF NOT EXISTS training_operations (
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    fingerprint text NOT NULL,
    result_version integer NOT NULL,
    PRIMARY KEY (account_id, id)
);
