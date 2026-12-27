import { randomUUID } from 'node:crypto'

import { activeNetwork, type StellarNetworkName } from '@intent/config'

import { databaseConfigured, getPool, withTimeout, type QueryFn } from './db'
import { describeExecution, type ExecutionFlow } from './execution-flow'
import { reportError } from './report'
import type { ActivityEntry } from '../chains/activity'

/**
 * What Intent records so its usage can be counted, and checked, later.
 *
 * Two small append-only logs, written as things happen and never changed:
 *
 *   usage_executions   one row per transaction a user submitted through the app
 *   agent_races  one row per agent competition, and one per agent in it
 *
 * They hold no emails and no text anyone typed or any model wrote. An execution
 * also carries what the signed transaction sold, read from its own bytes and
 * priced at the time (see execution-flow.ts), so volume can be counted. The hash
 * stays beside it, so any figure can be checked against the ledger by someone
 * who does not trust us.
 *
 * Writing is best effort and never in the way: a failure is reported and the
 * user's submit or race carries on exactly as if nothing had been recorded.
 *
 * The tables are created on first use, like the others here, because migration
 * files run only at first container init. Keep
 * packages/db/migrations/007_analytics.sql in sync.
 */

export const ANALYTICS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS usage_executions (
    id            UUID        PRIMARY KEY,
    network       TEXT        NOT NULL,
    hash          TEXT,
    account       TEXT        NOT NULL,
    kind          TEXT        NOT NULL,
    fee_sponsored BOOLEAN     NOT NULL,
    ok            BOOLEAN     NOT NULL,
    failure       TEXT,
    submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS usage_executions_hash_idx ON usage_executions (network, hash) WHERE hash IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS usage_executions_time_idx ON usage_executions (network, submitted_at)`,
  `CREATE INDEX IF NOT EXISTS usage_executions_account_idx ON usage_executions (network, account)`,
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS asset_in TEXT`,
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS asset_out TEXT`,
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS amount_in NUMERIC`,
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS volume_usd NUMERIC`,
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS race_id UUID`,
  `CREATE INDEX IF NOT EXISTS usage_executions_race_idx ON usage_executions (race_id) WHERE race_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS intent_reads (
    id         UUID        PRIMARY KEY,
    network    TEXT        NOT NULL,
    read_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    understood BOOLEAN     NOT NULL,
    action     TEXT,
    token_in   TEXT,
    token_out  TEXT,
    size_usd   NUMERIC,
    reason     TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS intent_reads_time_idx ON intent_reads (network, read_at)`,
  `CREATE TABLE IF NOT EXISTS agent_races (
    id          UUID        PRIMARY KEY,
    network     TEXT        NOT NULL,
    started_at  TIMESTAMPTZ NOT NULL,
    intent_type TEXT        NOT NULL,
    token_in    TEXT        NOT NULL,
    token_out   TEXT        NOT NULL,
    size_usd    NUMERIC,
    agents      INTEGER     NOT NULL,
    answered    INTEGER     NOT NULL,
    winner      TEXT,
    unanimous   BOOLEAN,
    outcome     TEXT        NOT NULL CHECK (outcome IN ('winner', 'no_winner', 'no_agent_answered')),
    duration_ms INTEGER     NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS agent_races_time_idx ON agent_races (network, started_at)`,
  `CREATE TABLE IF NOT EXISTS agent_proposals (
    race_id        UUID    NOT NULL REFERENCES agent_races (id),
    agent          TEXT    NOT NULL,
    model          TEXT,
    ok             BOOLEAN NOT NULL,
    failure        TEXT,
    latency_ms     INTEGER NOT NULL,
    score          NUMERIC,
    won            BOOLEAN NOT NULL,
    route_id       TEXT,
    execution_mode TEXT,
    PRIMARY KEY (race_id, agent)
  )`,
  // Only ever written for the winning row — see raceRecordFrom. A losing
  // agent's prose was never acted on, and keeping it would mean storing
  // free text from every model on every race rather than the one plan a
  // user's funds actually moved on.
  `ALTER TABLE agent_proposals ADD COLUMN IF NOT EXISTS reasoning TEXT`,
  // Races from before other chains ran are all Stellar's, which the default says.
  `ALTER TABLE agent_races ADD COLUMN IF NOT EXISTS chain TEXT NOT NULL DEFAULT 'stellar'`,
  // The chain each transaction ran on. Left null on rows from before it was
  // recorded, then filled below from what those rows already say.
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS chain TEXT`,
  `CREATE INDEX IF NOT EXISTS usage_executions_chain_idx ON usage_executions (network, chain, submitted_at)`,
  // Other chains' transactions used to be logged under their chain's name as the kind,
  // which said where they ran and not what they did.
  `UPDATE usage_executions SET chain = kind, kind = 'unknown'
     WHERE chain IS NULL AND kind IN ('solana', 'sui', 'near', 'avalanche', 'monad')`,
  // A cash-out names its chain only in its order, matched on the deposit hash, which
  // also says how much USDC it paid in when the row could not price it.
  `DO $$ BEGIN
     IF to_regclass('weave_orders') IS NOT NULL THEN
       UPDATE usage_executions e SET
         chain = w.chain,
         asset_in = coalesce(e.asset_in, 'USDC'),
         amount_in = coalesce(e.amount_in, w.amount::numeric),
         volume_usd = coalesce(e.volume_usd, w.amount::numeric)
       FROM weave_orders w
       WHERE e.chain IS NULL AND e.kind = 'offramp' AND e.hash IS NOT NULL
         AND w.deposit_hash = e.hash AND w.amount ~ '^[0-9]+([.][0-9]+)?$';
     END IF;
   END $$`,
  `UPDATE usage_executions SET chain = 'stellar' WHERE chain IS NULL`,
  // Set once a transaction logged without a value has been read back from its chain: 'chain'
  // when it was, 'unreadable' when its chain had no record of what it sold. See backfill-values.ts.
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS looked_up TEXT`,
  // Where a transaction ran and exactly what it did. Older rows stay null: nothing recorded them.
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS venue TEXT`,
  `ALTER TABLE usage_executions ADD COLUMN IF NOT EXISTS action TEXT`,
  // Reads from before this was recorded stay null: which chain they were typed on is not known.
  `ALTER TABLE intent_reads ADD COLUMN IF NOT EXISTS chain TEXT`,
]

export type ExecutionKind =
  | 'swap'
  | 'plan'
  | 'offer'
  | 'send'
  | 'lend'
  | 'offramp'
  | 'perp'
  // Actions only other chains run, kept apart so none is counted as volume.
  | 'withdraw'
  | 'borrow'
  | 'claim'
  | 'cancel'
  | 'invoice'
  /** A wrap, approval or storage step a later transaction needs. Moves nothing worth counting. */
  | 'setup'
  /** A transaction whose action could not be read back, so it is counted but never valued. */
  | 'unknown'

/** Where a transaction ran. Every chain but Stellar runs on mainnet only. */
export type ExecutionChain = 'stellar' | 'solana' | 'sui' | 'near' | 'avalanche' | 'monad'

export interface ExecutionRecord {
  network: StellarNetworkName
  /** Stellar when omitted. */
  chain?: ExecutionChain
  account: string
  kind: ExecutionKind
  feeSponsored: boolean
  ok: boolean
  /** Absent when the network refused the transaction before a hash existed. */
  hash?: string
  /** A fixed code, never an upstream message. */
  failure?: string
  /** What the transaction sold, when it could be read. */
  flow?: ExecutionFlow
  /** The venue it went through, by id, on chains that have them. */
  venue?: string
  /** The action it carried out, finer than `kind`: a supply and a repay are both `lend`. */
  action?: string
  /**
   * The agent race whose plan the user signed. Kept only when it names a race
   * on the same network that had a winner and began shortly before.
   */
  raceId?: string
  at?: Date
}

/** The parts of any submit route's result the log reads. */
export interface SubmitLike {
  ok: boolean
  hash?: string
  reason?: string
  code?: string
}

const CODE = /^[a-z][a-z0-9_]{0,39}$/

/**
 * A submit result as the log keeps it: whether it worked, the hash if there
 * is one, and a failure named by a short fixed code. Free text from an
 * upstream error is never copied across.
 */
export function executionFromResult<T extends SubmitLike>(
  result: T
): {
  ok: boolean
  hash?: string
  failure?: string
} {
  const hash = typeof result.hash === 'string' && result.hash !== '' ? { hash: result.hash } : {}
  if (result.ok) return { ok: true, ...hash }
  const named = result.reason ?? result.code
  const failure = typeof named === 'string' && CODE.test(named) ? named : 'unknown'
  return { ok: false, ...hash, failure }
}

/** Sorts an agent's error into a small fixed set, so no model output is stored. */
export function failureCode(error: unknown): string {
  const text = typeof error === 'string' ? error : ''
  if (/abort|time.?out|timed out/i.test(text)) return 'timeout'
  if (/429|rate.?limit|too many/i.test(text)) return 'rate_limited'
  if (/401|403|api.?key|unauthori[sz]ed|forbidden|auth/i.test(text)) return 'auth'
  if (/json|schema|invalid|malformed|parse/i.test(text)) return 'invalid_response'
  return 'error'
}

export interface RaceAttemptOk {
  agent: string
  model?: string
  ok: true
  latencyMs: number
  routeId?: string | undefined
  executionMode?: string | undefined
  /**
   * The agent's own explanation, shown live in the competition panel.
   * Carried through to storage only for the agent that won — see
   * `raceRecordFrom` — so a caller may pass this for every attempt without
   * checking who won themselves.
   */
  reasoning?: string | undefined
}

export interface RaceAttemptFailed {
  agent: string
  model?: string
  ok: false
  latencyMs: number
  error?: unknown
}

export interface RaceInput {
  id: string
  network: StellarNetworkName
  /** The chain the race ran on; Stellar when omitted. */
  chain?: string
  startedAt: Date
  durationMs: number
  intent: { type: string; tokenIn: string; tokenOut: string; sizeUsd: number | undefined }
  attempts: (RaceAttemptOk | RaceAttemptFailed)[]
  scores: Record<string, number>
  winner: string | null
  unanimous: boolean | null
}

export interface RaceRecord {
  id: string
  network: StellarNetworkName
  chain: string
  startedAt: Date
  intentType: string
  tokenIn: string
  tokenOut: string
  sizeUsd: number | null
  agents: number
  answered: number
  winner: string | null
  unanimous: boolean | null
  outcome: 'winner' | 'no_winner' | 'no_agent_answered'
  durationMs: number
  proposals: {
    agent: string
    model: string | null
    ok: boolean
    failure: string | null
    latencyMs: number
    score: number | null
    won: boolean
    routeId: string | null
    executionMode: string | null
    /** Only ever set when `won` is true; see `raceRecordFrom`. */
    reasoning: string | null
  }[]
}

/** The race as it is stored: counted, classified, and stripped of anything anyone wrote. */
export function raceRecordFrom(input: RaceInput): RaceRecord {
  const answered = input.attempts.filter((a) => a.ok).length
  const outcome =
    answered === 0 ? 'no_agent_answered' : input.winner !== null ? 'winner' : 'no_winner'
  const size = input.intent.sizeUsd

  return {
    id: input.id,
    network: input.network,
    chain: input.chain ?? 'stellar',
    startedAt: input.startedAt,
    intentType: input.intent.type,
    tokenIn: input.intent.tokenIn,
    tokenOut: input.intent.tokenOut,
    sizeUsd: typeof size === 'number' && Number.isFinite(size) ? size : null,
    agents: input.attempts.length,
    answered,
    winner: input.winner,
    unanimous: input.unanimous,
    outcome,
    durationMs: input.durationMs,
    proposals: input.attempts.map((a) => {
      const won = a.ok && a.agent === input.winner
      return a.ok
        ? {
            agent: a.agent,
            model: a.model ?? null,
            ok: true,
            failure: null,
            latencyMs: a.latencyMs,
            score: input.scores[a.agent] ?? null,
            won,
            routeId: a.routeId ?? null,
            executionMode: a.executionMode ?? null,
            // The single enforcement point: a losing agent's reasoning
            // never reaches a row, no matter what a caller passes in.
            reasoning: won ? (a.reasoning ?? null) : null,
          }
        : {
            agent: a.agent,
            model: a.model ?? null,
            ok: false,
            failure: failureCode(a.error),
            latencyMs: a.latencyMs,
            score: null,
            won: false,
            routeId: null,
            executionMode: null,
            reasoning: null,
          }
    }),
  }
}

export interface IntentReadRecord {
  network: StellarNetworkName
  /** The chain the instruction was typed on. */
  chain?: string
  understood: boolean
  action?: string
  tokenIn?: string
  tokenOut?: string
  sizeUsd?: number
  /** A fixed code for a read that failed, never free text. */
  reason?: string
  at?: Date
}

export interface AnalyticsRepo {
  ensureSchema: () => Promise<void>
  recordIntentRead: (record: IntentReadRecord) => Promise<void>
  recordExecution: (record: ExecutionRecord) => Promise<void>
  recordRace: (record: RaceRecord) => Promise<void>
  historyForAccount: (query: HistoryQuery) => Promise<HistoryPage>
  activityForAccount: (query: ActivityQuery) => Promise<ActivityEntry[]>
}

export interface ActivityQuery {
  network: StellarNetworkName
  chain: ExecutionChain
  account: string
}

/** The most a wallet's history lists. */
const ACTIVITY_LIMIT = 100

export interface HistoryQuery {
  network: StellarNetworkName
  account: string
  /** 1-based; the first page when omitted. */
  page?: number
  pageSize?: number
}

export interface HistoryEntry {
  raceId: string
  /** The chain the race ran on, since one EVM address can have raced on several. */
  chain: string
  startedAt: string
  tokenIn: string
  tokenOut: string
  sizeUsd: number | null
  winner: string | null
  winningModel: string | null
  /** The winning agent's own words, when one won and said something. */
  reasoning: string | null
  /** The hash of the transaction this account actually submitted for this race, if any. */
  executedHash: string | null
  /** Whether that transaction is known to have gone through. */
  executedOk: boolean
}

export interface HistoryPage {
  entries: HistoryEntry[]
  /** Whether a further page exists, for simple "load more" paging. */
  hasMore: boolean
}

export function createAnalyticsRepo(query: QueryFn): AnalyticsRepo {
  return {
    async ensureSchema() {
      for (const statement of ANALYTICS_DDL) await query(statement)
    },

    async recordExecution(r) {
      // A hash is recorded once per network however often it is submitted.
      await query(
        `INSERT INTO usage_executions
           (id, network, hash, account, kind, fee_sponsored, ok, failure, submitted_at,
            asset_in, asset_out, amount_in, volume_usd, chain, venue, action, race_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $15, $16, $17,
           (SELECT id FROM agent_races
             WHERE id = $14::uuid AND network = $2 AND winner IS NOT NULL
               AND chain = $15
               AND started_at <= $9::timestamptz
               AND started_at > $9::timestamptz - interval '30 minutes'))
         ON CONFLICT DO NOTHING`,
        [
          randomUUID(),
          r.network,
          r.hash ?? null,
          r.account,
          r.kind,
          r.feeSponsored,
          r.ok,
          r.failure ?? null,
          (r.at ?? new Date()).toISOString(),
          r.flow?.assetIn ?? null,
          r.flow?.assetOut ?? null,
          r.flow?.amountIn ?? null,
          r.flow?.volumeUsd ?? null,
          r.raceId ?? null,
          r.chain ?? 'stellar',
          r.venue ?? null,
          r.action ?? null,
        ]
      )
    },

    /**
     * What a wallet did on one chain through this app, newest first. Failures that never left are
     * not history, and a wrap or approval is only a step of what came after it. A transaction sent
     * with no outcome yet stays, because it may well have gone through.
     *
     * Open to any address for the reason `historyForAccount` is: these are hashes, tokens and
     * amounts already public on the chain. Nothing a person typed or banked with is returned.
     */
    async activityForAccount({ network, chain, account }) {
      const { rows } = await query(
        `SELECT hash, kind, action, venue, asset_in, asset_out, amount_in, ok, submitted_at
           FROM usage_executions
          WHERE network = $1 AND chain = $2
            AND (account = $3
                 OR ($3 ~ '^0x[0-9a-fA-F]{40}$' AND lower(account) = lower($3)))
            AND hash IS NOT NULL
            AND (ok OR failure = 'pending')
            AND kind <> 'setup'
          ORDER BY submitted_at DESC
          LIMIT $4`,
        [network, chain, account, ACTIVITY_LIMIT]
      )
      return rows.map((row) => ({
        hash: String(row['hash']),
        kind: String(row['kind']),
        action: (row['action'] as string | null) ?? null,
        venue: (row['venue'] as string | null) ?? null,
        assetIn: (row['asset_in'] as string | null) ?? null,
        assetOut: (row['asset_out'] as string | null) ?? null,
        amountIn: row['amount_in'] === null ? null : String(row['amount_in']),
        confirmed: row['ok'] === true,
        at: new Date(row['submitted_at'] as string).toISOString(),
      }))
    },

    async recordIntentRead(r) {
      await query(
        `INSERT INTO intent_reads
           (id, network, read_at, understood, action, token_in, token_out, size_usd, reason, chain)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          randomUUID(),
          r.network,
          (r.at ?? new Date()).toISOString(),
          r.understood,
          r.action ?? null,
          r.tokenIn ?? null,
          r.tokenOut ?? null,
          typeof r.sizeUsd === 'number' && Number.isFinite(r.sizeUsd) ? r.sizeUsd : null,
          r.reason ?? null,
          r.chain ?? 'stellar',
        ]
      )
    },

    async recordRace(r) {
      await query(
        `INSERT INTO agent_races
           (id, network, started_at, intent_type, token_in, token_out, size_usd,
            agents, answered, winner, unanimous, outcome, duration_ms, chain)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT DO NOTHING`,
        [
          r.id,
          r.network,
          r.startedAt.toISOString(),
          r.intentType,
          r.tokenIn,
          r.tokenOut,
          r.sizeUsd,
          r.agents,
          r.answered,
          r.winner,
          r.unanimous,
          r.outcome,
          r.durationMs,
          r.chain,
        ]
      )
      for (const p of r.proposals) {
        await query(
          `INSERT INTO agent_proposals
             (race_id, agent, model, ok, failure, latency_ms, score, won, route_id, execution_mode, reasoning)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT DO NOTHING`,
          [
            r.id,
            p.agent,
            p.model,
            p.ok,
            p.failure,
            p.latencyMs,
            p.score,
            p.won,
            p.routeId,
            p.executionMode,
            p.reasoning,
          ]
        )
      }
    },

    /**
     * A wallet's own races, each with the winning agent's reasoning and the
     * hash this account actually submitted for it, if any.
     *
     * Joined through `usage_executions.race_id` — the same correlation
     * `recordExecution` already writes — rather than a new column on
     * `agent_races`: a race has no wallet of its own (it can run before a
     * wallet is connected, and more than one race can precede one
     * execution), but *this account's execution* of it is exactly the fact
     * that makes a race "this wallet's history" rather than an anonymous
     * one. A race nobody from this account ever executed is not returned:
     * there is nothing to explain to this wallet about a plan it never
     * acted on, winning or not.
     *
     * An EVM address matches whatever its casing, since a wallet may report it checksummed
     * on one call and lower-case on another; every other chain's address is exact, as
     * Solana and Sui addresses are case-sensitive.
     *
     * `address` scopes by equality on an indexed column — the same trust
     * model every other wallet-scoped read in this app uses (naira orders,
     * swap history): whoever knows the address can read what it did. That
     * is a deliberate, already-standing choice, not one made new here.
     */
    async historyForAccount({ network, account, page = 1, pageSize = 20 }) {
      const limit = Math.max(1, Math.min(100, pageSize))
      const offset = Math.max(0, (Math.max(1, page) - 1) * limit)
      const { rows } = await query(
        `SELECT r.id AS race_id, r.chain, r.started_at, r.token_in, r.token_out, r.size_usd,
                r.winner, p.model AS winning_model, p.reasoning, e.hash AS executed_hash,
                e.ok AS executed_ok
           FROM usage_executions e
           JOIN agent_races r ON r.id = e.race_id
           LEFT JOIN agent_proposals p ON p.race_id = r.id AND p.won
          WHERE e.network = $1
            AND (e.account = $2
                 OR ($2 ~ '^0x[0-9a-fA-F]{40}$' AND lower(e.account) = lower($2)))
          ORDER BY r.started_at DESC
          LIMIT $3 OFFSET $4`,
        [network, account, limit + 1, offset]
      )
      const entries = rows.slice(0, limit).map((row) => ({
        raceId: String(row['race_id']),
        chain: String(row['chain']),
        startedAt: new Date(row['started_at'] as string).toISOString(),
        tokenIn: String(row['token_in']),
        tokenOut: String(row['token_out']),
        sizeUsd: row['size_usd'] === null ? null : Number(row['size_usd']),
        winner: (row['winner'] as string | null) ?? null,
        winningModel: (row['winning_model'] as string | null) ?? null,
        reasoning: (row['reasoning'] as string | null) ?? null,
        executedHash: (row['executed_hash'] as string | null) ?? null,
        executedOk: row['executed_ok'] === true,
      }))
      return { entries, hasMore: rows.length > limit }
    },
  }
}

const globalForAnalytics = globalThis as unknown as { intentAnalyticsSchema?: Promise<void> }

/** Every statement is bounded, so a database that hangs holds a request for this long and no more. */
const WRITE_TIMEOUT_MS = 1_500

/** The production repository, over the shared pool; the tables are created on first use. */
export async function getAnalyticsRepo(): Promise<AnalyticsRepo> {
  const pool = getPool()
  const repo = createAnalyticsRepo(async (sql, params) => {
    const result = await withTimeout(pool.query(sql, params), WRITE_TIMEOUT_MS)
    return { rows: result.rows as Record<string, unknown>[] }
  })

  if (globalForAnalytics.intentAnalyticsSchema === undefined) {
    globalForAnalytics.intentAnalyticsSchema = repo.ensureSchema().catch((e: unknown) => {
      // A failed attempt must not be cached as success.
      delete globalForAnalytics.intentAnalyticsSchema
      throw e
    })
  }
  await globalForAnalytics.intentAnalyticsSchema
  return repo
}

export interface LogExecutionInput {
  kind: ExecutionKind
  /** Stellar when omitted. */
  chain?: ExecutionChain
  account: string
  feeSponsored: boolean
  result: SubmitLike
  /** The signed envelope that was sent, so what it moved can be recorded. */
  signedXdr?: string
  /** What it moved, where the caller already knows and there is no Stellar envelope to read. */
  flow?: ExecutionFlow
  /** The venue it went through, by id. */
  venue?: string
  /** The action it carried out, finer than `kind`. */
  action?: string
  /** Set for actions on other chains, which only run on mainnet. Defaults to the page's Stellar network. */
  network?: StellarNetworkName
}

export const RACE_HEADER = 'x-intent-race'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The race a request says it follows, when it is in a request and well formed. */
async function raceFromRequest(): Promise<string | undefined> {
  try {
    const { headers } = await import('next/headers')
    const value = (await headers()).get(RACE_HEADER)
    return value !== null && UUID.test(value) ? value.toLowerCase() : undefined
  } catch {
    return undefined
  }
}

/** What the transaction sold, or nothing: a failure to read it must never cost the row itself. */
async function readFlowSafely(input: LogExecutionInput): Promise<ExecutionFlow | undefined> {
  if (!input.result.ok) return undefined
  if (input.flow !== undefined) return input.flow
  if (input.signedXdr === undefined) return undefined
  try {
    return await describeExecution(input.signedXdr)
  } catch (e) {
    reportError('analytics/flow', e, { kind: input.kind })
    return undefined
  }
}

/**
 * Records a submitted transaction. Never throws and never waits long: with no
 * database it does nothing, and any failure is reported and swallowed so the
 * user's transaction is unaffected.
 */
export async function logExecution(input: LogExecutionInput): Promise<void> {
  if (!databaseConfigured()) return
  try {
    const repo = await getAnalyticsRepo()
    const flow = await readFlowSafely(input)
    const raceId = await raceFromRequest()
    await repo.recordExecution({
      network: input.network ?? activeNetwork(),
      chain: input.chain ?? 'stellar',
      account: input.account,
      kind: input.kind,
      feeSponsored: input.feeSponsored,
      ...executionFromResult(input.result),
      ...(flow === undefined ? {} : { flow }),
      ...(input.venue === undefined ? {} : { venue: input.venue }),
      ...(input.action === undefined ? {} : { action: input.action }),
      ...(raceId === undefined ? {} : { raceId }),
    })
  } catch (e) {
    reportError('analytics/execution', e, { kind: input.kind })
  }
}

/**
 * Records how a typed instruction was read: the action, tokens and size the model
 * understood, or the fixed reason it did not. The sentence itself is never stored.
 */
export async function logIntentRead(input: Omit<IntentReadRecord, 'network'>): Promise<void> {
  if (!databaseConfigured()) return
  try {
    const repo = await getAnalyticsRepo()
    const offStellar = input.chain !== undefined && input.chain !== 'stellar'
    // Other chains run on mainnet only, whatever Stellar network this deployment defaults to.
    await repo.recordIntentRead({ network: offStellar ? 'mainnet' : activeNetwork(), ...input })
  } catch (e) {
    reportError('analytics/intent', e, { understood: input.understood })
  }
}

/** Records an agent race. Same promise as `logExecution`: best effort, never in the way. */
export async function logRace(input: RaceInput): Promise<void> {
  if (!databaseConfigured()) return
  try {
    const repo = await getAnalyticsRepo()
    await repo.recordRace(raceRecordFrom(input))
  } catch (e) {
    reportError('analytics/race', e, { network: input.network })
  }
}
