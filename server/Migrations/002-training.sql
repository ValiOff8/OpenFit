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
