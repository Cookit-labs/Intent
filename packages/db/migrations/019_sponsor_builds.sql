-- Transactions the account service built for a smart account, which the fee
-- sponsor will pay for exactly once. The sponsor is the source of a smart
-- account's transaction, so anything it signs it pays for; a row here is the
-- only thing that makes a transaction its to sign. Rows are taken when used
-- and left to expire otherwise.
--
-- sponsor_turns lets one of those transactions out at a time per sponsor, so
-- two people paying together never use the same sequence number.
--
-- This file only runs when the Postgres container is first initialised. An
-- existing database never sees it, so apps/dapp/lib/server/sponsor-builds.ts and
-- sponsor-turns.ts run the same idempotent statements on first use. Keep them in
-- sync.

CREATE TABLE IF NOT EXISTS sponsor_builds (
  -- The transaction's hash with its authorisation signatures cleared.
  fingerprint  TEXT         PRIMARY KEY,
  -- The smart account (C...) the transaction acts for.
  account      TEXT         NOT NULL,
  network      TEXT         NOT NULL,
  expires_at   TIMESTAMPTZ  NOT NULL
);

CREATE INDEX IF NOT EXISTS sponsor_builds_expires_idx ON sponsor_builds (expires_at);

CREATE TABLE IF NOT EXISTS sponsor_turns (
  sponsor     TEXT         NOT NULL,
  network     TEXT         NOT NULL,
  -- Whoever is sending now. A turn nobody gave back ends at held_until.
  holder      TEXT         NOT NULL,
  held_until  TIMESTAMPTZ  NOT NULL,
  PRIMARY KEY (sponsor, network)
);
