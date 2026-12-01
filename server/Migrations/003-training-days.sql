CREATE TABLE training_days (
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    version integer NOT NULL,
    cipher text,
    PRIMARY KEY (account_id, id)
);

CREATE TABLE training_day_operations (
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    fingerprint text NOT NULL,
    result_version integer NOT NULL,
    PRIMARY KEY (account_id, id)
);
