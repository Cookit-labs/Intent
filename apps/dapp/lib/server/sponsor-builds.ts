import type { StellarNetworkName } from '@intent/config'

import { getPool, withTimeout, type QueryFn } from './db'

/**
 * The account service's receipts for the smart-account transactions it built.
 *
 * A smart account cannot be a transaction's source, so the sponsor is: it
 * signs the envelope and pays the fee and resource costs, while the account
 * authorises its own invocation through Soroban auth entries. That makes
 * every envelope the sponsor signs a cost to the sponsor, and the only ones
 * it may sign are the ones this app built. `record` is the account service
 * saying "I built this"; `take` is the sponsor using that, once.
 *
 * Takes a query function rather than the pool, like the sponsor ledger, so
 * the unit tests run it over an in-memory fake. `getSponsorBuilds` is the
 * production wiring.
 */

export interface SponsorBuild {
  fingerprint: string
  account: string
  network: StellarNetworkName
  expiresAt: Date
}

export interface SponsorBuilds {
  ensureSchema: () => Promise<void>
  record: (build: SponsorBuild) => Promise<void>
  /**
   * Removes and confirms the receipt, when one matches and has not expired.
   * One statement, so two submissions of the same envelope cannot both have it.
   */
  take: (
    fingerprint: string,
    account: string,
    network: StellarNetworkName,
    now?: Date
  ) => Promise<boolean>
}

/** As `019_sponsor_builds.sql` states it. Keep the two in sync. */
export const SPONSOR_BUILDS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS sponsor_builds (
    fingerprint  TEXT         PRIMARY KEY,
    account      TEXT         NOT NULL,
    network      TEXT         NOT NULL,
    expires_at   TIMESTAMPTZ  NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sponsor_builds_expires_idx ON sponsor_builds (expires_at)`,
]

export function createSponsorBuilds(query: QueryFn): SponsorBuilds {
  return {
    async ensureSchema() {
      for (const statement of SPONSOR_BUILDS_DDL) await query(statement)
    },

    async record({ fingerprint, account, network, expiresAt }) {
      await query(`DELETE FROM sponsor_builds WHERE expires_at < now()`)
      await query(
        `INSERT INTO sponsor_builds (fingerprint, account, network, expires_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (fingerprint) DO NOTHING`,
        [fingerprint, account, network, expiresAt.toISOString()]
      )
    },

    async take(fingerprint, account, network, now = new Date()) {
      const { rows } = await query(
        `DELETE FROM sponsor_builds
         WHERE fingerprint = $1 AND account = $2 AND network = $3 AND expires_at > $4
         RETURNING fingerprint`,
        [fingerprint, account, network, now.toISOString()]
      )
      return rows.length > 0
    },
  }
}

const BUILDS_TIMEOUT_MS = 2_000

const globalForBuilds = globalThis as unknown as { intentSponsorBuildsSchema?: Promise<void> }

export async function getSponsorBuilds(): Promise<SponsorBuilds> {
  const pool = getPool()
  const builds = createSponsorBuilds(async (sql, params) => {
    const result = await withTimeout(pool.query(sql, params), BUILDS_TIMEOUT_MS)
    return { rows: result.rows as Record<string, unknown>[] }
  })

  if (globalForBuilds.intentSponsorBuildsSchema === undefined) {
    globalForBuilds.intentSponsorBuildsSchema = builds.ensureSchema().catch((e: unknown) => {
      delete globalForBuilds.intentSponsorBuildsSchema
      throw e
    })
  }
  await globalForBuilds.intentSponsorBuildsSchema

  return builds
}
