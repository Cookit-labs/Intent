-- Transactions the account service built for a smart account, which the fee
-- sponsor will pay for exactly once. The sponsor is the source of a smart
-- account's transaction, so anything it signs it pays for; a row here is the
-- only thing that makes a transaction its to sign. Rows are taken when used
-- and left to expire otherwise.
--
-- This file only runs when the Postgres container is first initialised. An
-- existing database never sees it, so apps/dapp/lib/server/sponsor-builds.ts
-- runs the same idempotent statements on first use. Keep the two in sync.

CREATE TABLE IF NOT EXISTS sponsor_builds (
  -- The transaction's hash with its authorisation signatures cleared.
  fingerprint  TEXT         PRIMARY KEY,
  -- The smart account (C...) the transaction acts for.
  account      TEXT         NOT NULL,
  network      TEXT         NOT NULL,
  expires_at   TIMESTAMPTZ  NOT NULL
);

CREATE INDEX IF NOT EXISTS sponsor_builds_expires_idx ON sponsor_builds (expires_at);
