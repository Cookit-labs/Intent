-- Smart accounts opened with a passkey, and how their owners stay signed in.
--
-- This file only runs when the Postgres container is first initialised. An
-- existing database never sees it, so apps/dapp/lib/accounts/store.ts runs the
-- same idempotent statements on first use. Keep them in sync.

CREATE TABLE IF NOT EXISTS smart_accounts (
  user_id        UUID         NOT NULL,
  chain          TEXT         NOT NULL,
  network        TEXT         NOT NULL,
  address        TEXT         NOT NULL,
  -- The passkey the address was made from. Its private half never leaves the owner's devices.
  credential_id  TEXT         NOT NULL,
  -- Uncompressed P-256 point, as hex. The account can't be opened without it.
  public_key     TEXT         NOT NULL,
  deployed_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  PRIMARY KEY (credential_id, chain, network)
);

CREATE INDEX IF NOT EXISTS smart_accounts_user_idx ON smart_accounts (user_id);

-- Each is used once, then deleted.
CREATE TABLE IF NOT EXISTS passkey_challenges (
  challenge   TEXT         PRIMARY KEY,
  expires_at  TIMESTAMPTZ  NOT NULL
);

-- Only hashes. A family is one sign-in on one device, and every refresh adds to it.
CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_hash  TEXT         PRIMARY KEY,
  user_id     UUID         NOT NULL,
  family      UUID         NOT NULL,
  expires_at  TIMESTAMPTZ  NOT NULL,
  used_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS refresh_tokens_family_idx ON refresh_tokens (family);

-- Payments built for an owner to approve. Each is sent once, and asking again
-- gives the first answer.
CREATE TABLE IF NOT EXISTS account_payments (
  id          UUID         PRIMARY KEY,
  user_id     UUID         NOT NULL,
  network     TEXT         NOT NULL,
  account     TEXT         NOT NULL,
  -- What the owner's passkey has to sign.
  payload     TEXT         NOT NULL,
  -- The call itself. Only the chain's adapter reads it.
  state       TEXT         NOT NULL,
  expires_at  TIMESTAMPTZ  NOT NULL,
  -- When it was sent, and under which hash. Set before it goes out.
  sent_at     TIMESTAMPTZ,
  hash        TEXT,
  -- The answer, once there is a definite one.
  result      TEXT
);
