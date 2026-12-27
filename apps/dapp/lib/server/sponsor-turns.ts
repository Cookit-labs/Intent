import type { StellarNetworkName } from '@intent/config'

import { getPool, withTimeout, type QueryFn } from './db'

/**
 * Whose turn it is to send a transaction with the sponsor as its source.
 *
 * One row per sponsor and network, held by one sender at a time. A sender that
 * dies without giving it back loses it at `held_until`. Takes a query function
 * rather than the pool, like the sponsor ledger.
 */
export interface SponsorTurns {
  ensureSchema: () => Promise<void>
  /** One statement, so two senders cannot both have it. */
  take: (sponsor: string, network: StellarNetworkName, holder: string) => Promise<boolean>
  release: (sponsor: string, network: StellarNetworkName, holder: string) => Promise<void>
}

/**
 * How long a turn lasts when nobody gives it back. Longer than a submission
 * waits for Horizon (its POST, then 25 seconds of looking it up).
 */
export const TURN_SECONDS = 90

/** As `019_sponsor_builds.sql` states it. Keep the two in sync. */
export const SPONSOR_TURNS_DDL = `CREATE TABLE IF NOT EXISTS sponsor_turns (
  sponsor     TEXT         NOT NULL,
  network     TEXT         NOT NULL,
  holder      TEXT         NOT NULL,
  held_until  TIMESTAMPTZ  NOT NULL,
  PRIMARY KEY (sponsor, network)
)`

export function createSponsorTurns(query: QueryFn): SponsorTurns {
  return {
    async ensureSchema() {
      await query(SPONSOR_TURNS_DDL)
    },

    async take(sponsor, network, holder) {
      const { rows } = await query(
        `INSERT INTO sponsor_turns (sponsor, network, holder, held_until)
         VALUES ($1, $2, $3, now() + make_interval(secs => $4))
         ON CONFLICT (sponsor, network) DO UPDATE
           SET holder = EXCLUDED.holder, held_until = EXCLUDED.held_until
           WHERE sponsor_turns.held_until <= now()
         RETURNING holder`,
        [sponsor, network, holder, TURN_SECONDS]
      )
      return rows.length > 0
    },

    async release(sponsor, network, holder) {
      await query(`DELETE FROM sponsor_turns WHERE sponsor = $1 AND network = $2 AND holder = $3`, [
        sponsor,
        network,
        holder,
      ])
    },
  }
}

const TURNS_TIMEOUT_MS = 2_000

const globalForTurns = globalThis as unknown as { intentSponsorTurnsSchema?: Promise<void> }

export async function getSponsorTurns(): Promise<SponsorTurns> {
  const pool = getPool()
  const turns = createSponsorTurns(async (sql, params) => {
    const result = await withTimeout(pool.query(sql, params), TURNS_TIMEOUT_MS)
    return { rows: result.rows as Record<string, unknown>[] }
  })

  if (globalForTurns.intentSponsorTurnsSchema === undefined) {
    globalForTurns.intentSponsorTurnsSchema = turns.ensureSchema().catch((e: unknown) => {
      delete globalForTurns.intentSponsorTurnsSchema
      throw e
    })
  }
  await globalForTurns.intentSponsorTurnsSchema

  return turns
}
