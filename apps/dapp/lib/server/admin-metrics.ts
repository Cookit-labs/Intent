import type { StellarNetworkName } from '@intent/config'

import { getNairaOrderRepo } from '../naira/orders'
import { getAnalyticsRepo, type ExecutionChain } from './analytics'
import { databaseConfigured, getPool, withTimeout, type QueryFn } from './db'
import { reportError } from './report'
import { dayTotalKey } from './sponsor-ledger'

/**
 * The numbers the admin dashboard shows, read from the usage log.
 *
 * Every query is for one network and one date range, and takes both as
 * parameters: nothing here can add testnet to mainnet, because there is no
 * statement without a network in it. A scope is one chain, or all of them
 * together; every chain but Stellar runs on mainnet only, so all chains is
 * always mainnet.
 *
 * Definitions, fixed here so the page and any export agree:
 *   - a transaction counts only if the network accepted it;
 *   - headline volume is the dollar value of what the user sold, sent or cashed
 *     out, for swaps, plans, offers, sends, cash-outs and transactions whose type is unknown. Each transaction is
 *     counted at its own value, so a convert-first payout appears as its swap
 *     and its deposit, as two transactions. Lending is its own line and is not
 *     added to it;
 *   - a transaction with no price is counted but marked unvalued, never guessed.
 */

export type RangeKey = '7d' | '30d' | '90d' | 'all'

export const RANGES: readonly RangeKey[] = ['7d', '30d', '90d', 'all']

// 'unknown' is a transaction whose type could not be read but whose value could: money left the
// wallet all the same, so it is in the total like the rest.
export const HEADLINE_KINDS = ['swap', 'plan', 'offer', 'send', 'offramp', 'unknown'] as const

const DAY_MS = 86_400_000
const STROOPS_PER_XLM = 10_000_000

/**
 * A row's dollar value. Rows logged while the price oracle was slow have no
 * `volume_usd`; a USDC amount is its own dollar value, so it is read as one
 * rather than reported as unpriced.
 */
const VALUE_USD = `coalesce(volume_usd, CASE WHEN asset_in = 'USDC' THEN amount_in END)`

/**
 * What a transaction was, for the admin. The logged kind, except that staking and unstaking are
 * logged as lending and withdrawing, and are told apart here by their action.
 */
const TYPE_SQL = `CASE WHEN action IN ('stake', 'unstake') THEN action ELSE kind END`

/** Rows logged before the chain was recorded were all Stellar's. */
const CHAIN_OF = `coalesce(chain, 'stellar')`

export type AdminChain = 'all' | ExecutionChain

export const ADMIN_CHAINS: readonly AdminChain[] = [
  'all',
  'stellar',
  'solana',
  'sui',
  'near',
  'avalanche',
  'monad',
]

export function isAdminChain(value: unknown): value is AdminChain {
  return typeof value === 'string' && (ADMIN_CHAINS as readonly string[]).includes(value)
}

export interface Scope {
  network: StellarNetworkName
  /** Every chain when omitted. */
  chain?: AdminChain
  range: RangeKey
}

/** Fixed text per chain, so a chain is never written into a statement from anything a request said. */
const CHAIN_SQL: Record<ExecutionChain, string> = {
  stellar: `'stellar'`,
  solana: `'solana'`,
  sui: `'sui'`,
  near: `'near'`,
  avalanche: `'avalanche'`,
  monad: `'monad'`,
}

function onChain(scope: Scope, alias = ''): string {
  const chain = scope.chain ?? 'all'
  return chain === 'all' ? '' : ` AND ${alias}chain = ${CHAIN_SQL[chain]}`
}

/** Naira payouts run on Stellar only. */
function nairaOn(scope: Scope): string {
  const chain = scope.chain ?? 'all'
  return chain === 'all' || chain === 'stellar' ? '' : ' AND false'
}

/** The first instant of a range, or null for all time. Whole days, in UTC. */
export function rangeStart(range: RangeKey, now: Date = new Date()): Date | null {
  if (range === 'all') return null
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  return new Date(today - (days - 1) * DAY_MS)
}

export function isRange(value: unknown): value is RangeKey {
  return typeof value === 'string' && (RANGES as readonly string[]).includes(value)
}

const num = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const maybe = (value: unknown): number | null =>
  value === null || value === undefined ? null : num(value)

const money = (value: unknown): number => Math.round(num(value) * 100) / 100

const day = (value: unknown): string =>
  (value instanceof Date ? value : new Date(String(value))).toISOString().slice(0, 10)

export interface Overview {
  transactions: number
  failed: number
  successRate: number | null
  volumeUsd: number
  lendUsd: number
  unvalued: number
  wallets: number
  newWallets: number
  sponsored: number
  intents: number
  reads: { understood: number; unreadable: number }
}

export interface SeriesPoint {
  day: string
  transactions: number
  failed: number
  volumeUsd: number
  wallets: number
}

/** What the fee sponsor paid on a day, from its ledger. */
export interface SponsorDay {
  day: string
  feesXlm: number
  transactions: number
}

export interface KindRow {
  kind: string
  transactions: number
  failed: number
  volumeUsd: number
}

export interface PairRow {
  chain: string
  assetIn: string
  assetOut: string | null
  transactions: number
  volumeUsd: number
}

/** One chain's activity over the range, with its volume day by day. */
export interface ChainRow {
  chain: string
  transactions: number
  failed: number
  successRate: number | null
  volumeUsd: number
  wallets: number
  /** Accepted transactions whose type was not recorded. */
  unknown: number
  /** Accepted transactions in the headline whose value could not be priced. */
  unvalued: number
  series: { day: string; value: number }[]
}

/** How many transactions of one type ran on one chain, and their value. */
export interface ChainTypeRow {
  chain: string
  type: string
  transactions: number
  volumeUsd: number
}

/** An app a transaction went through, on chains that record one. */
export interface VenueRow {
  chain: string
  venue: string
  transactions: number
  volumeUsd: number
}

/** Off-ramp orders on one chain: how many were made, deposited into and paid. */
export interface OffRampChainRow {
  chain: string
  orders: number
  deposited: number
  paid: number
  paidUsd: number
  /** Naira paid, for orders paid in naira. */
  paidNgn: number
}

/** Naira paid to banks on one chain: every provider's off-ramps, and on Stellar the naira form. */
export interface NairaChainRow {
  chain: string
  orders: number
  ngn: number
}

export interface OffRampProviderRow {
  provider: string
  orders: number
  paid: number
  paidUsd: number
}

/**
 * An off-ramp whose deposit left the user's wallet and that is not paid or refunded. Holds no
 * account number or holder name: the last four digits tell two orders apart.
 */
export interface OffRampAttentionRow {
  id: string
  chain: string
  provider: string
  status: string
  providerStatus: string
  amount: string
  currency: string
  estimate: number
  at: string
  depositHash: string
  institution: string
  accountTail: string
}

export interface OffRampReport {
  byChain: OffRampChainRow[]
  byProvider: OffRampProviderRow[]
  attention: OffRampAttentionRow[]
}

export interface WalletRow {
  account: string
  transactions: number
  volumeUsd: number
  firstSeen: string
  lastSeen: string
}

export interface TransactionRow {
  id: string
  chain: string
  hash: string | null
  account: string
  kind: string
  /** The finer action on chains that record one: stake, supply, repay and the like. */
  action: string | null
  /** The app it went through, on chains that record one. */
  venue: string | null
  ok: boolean
  failure: string | null
  feeSponsored: boolean
  at: string
  assetIn: string | null
  assetOut: string | null
  amountIn: string | null
  volumeUsd: number | null
}

export interface TransactionFilter {
  kind?: string
  ok?: boolean
  sponsored?: boolean
  limit: number
  offset: number
}

export interface AgentRow {
  agent: string
  model: string | null
  races: number
  answered: number
  wins: number
  /** Transactions the user signed from a plan this agent won. */
  executed: number
  executedUsd: number
  p50Ms: number | null
  p95Ms: number | null
}

export interface AgentsReport {
  races: number
  answerRate: number | null
  noAnswer: number
  unanimousRate: number | null
  p50Ms: number | null
  p95Ms: number | null
  /** Confirmed transactions that followed an agent race, and their value. */
  executed: { count: number; usd: number }
  agents: AgentRow[]
  failures: { reason: string; count: number }[]
}

export interface IntentsReport {
  byType: { type: string; count: number }[]
  rules: { status: string; count: number }[]
  reads: { understood: number; unreadable: number }
}

export interface WaitlistCounts {
  pending: number
  accepted: number
  rejected: number
}

/**
 * A payout whose payment left the user's wallet and that the provider has not
 * paid out. Holds no bank account number or holder name: the last four digits
 * are enough to tell two orders apart.
 */
export interface NairaAttentionRow {
  id: string
  at: string
  status: string
  coin: string
  amount: string
  amountNgn: number
  bankName: string
  accountTail: string
  paymentHash: string
}

export interface NairaReport {
  orders: number
  paid: { count: number; ngn: number }
  /**
   * What left the wallets as cash-outs, in dollars, from the usage log. It is
   * the figure to set beside the provider's own volume. `unvalued` counts
   * cash-outs whose value could not be priced, so a short total is explained
   * rather than silent.
   */
  cashedOut: { count: number; usd: number; unvalued: number }
  /** Orders by status, and how many of them had their payment sent. */
  byStatus: { status: string; count: number; sent: number; ngn: number }[]
  /** Which asset the deposit was made in: XLM direct, or USDC after a swap. */
  byCoin: { coin: string; orders: number; paid: number; paidNgn: number }[]
  /**
   * Not limited to the date range: a payment that was sent and never paid out
   * matters however old it is, until it is resolved.
   */
  attention: NairaAttentionRow[]
}

export interface MetricsRepo {
  overview: (scope: Scope, now?: Date) => Promise<Overview>
  series: (scope: Scope, now?: Date) => Promise<SeriesPoint[]>
  sponsorDays: (scope: Scope, now?: Date) => Promise<SponsorDay[]>
  byKind: (scope: Scope, now?: Date) => Promise<KindRow[]>
  pairs: (scope: Scope, now?: Date) => Promise<PairRow[]>
  byChain: (scope: Scope, now?: Date) => Promise<ChainRow[]>
  typesByChain: (scope: Scope, now?: Date) => Promise<ChainTypeRow[]>
  venues: (scope: Scope, now?: Date) => Promise<VenueRow[]>
  offRamps: (scope: Scope, now?: Date) => Promise<OffRampReport>
  nairaByChain: (scope: Scope, now?: Date) => Promise<NairaChainRow[]>
  wallets: (scope: Scope, now?: Date) => Promise<WalletRow[]>
  transactions: (
    scope: Scope,
    filter: TransactionFilter,
    now?: Date
  ) => Promise<{ total: number; rows: TransactionRow[] }>
  agents: (scope: Scope, now?: Date) => Promise<AgentsReport>
  intents: (scope: Scope, now?: Date) => Promise<IntentsReport>
  waitlist: () => Promise<WaitlistCounts>
  naira: (scope: Scope, now?: Date) => Promise<NairaReport>
}

/** Every day from the first to the last, so a quiet day is a zero and not a gap in the chart. */
function fillDays(rows: SeriesPoint[], from: Date | null, now: Date): SeriesPoint[] {
  const first = from ?? (rows[0] === undefined ? null : new Date(`${rows[0].day}T00:00:00Z`))
  if (first === null) return []
  const byDay = new Map(rows.map((r) => [r.day, r]))
  const out: SeriesPoint[] = []
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  for (let t = first.getTime(); t <= end; t += DAY_MS) {
    const key = new Date(t).toISOString().slice(0, 10)
    out.push(byDay.get(key) ?? { day: key, transactions: 0, failed: 0, volumeUsd: 0, wallets: 0 })
  }
  return out
}

/** A table that was never created reads as empty: standing rules appear only once someone makes one. */
async function orEmpty(
  work: Promise<{ rows: Record<string, unknown>[] }>
): Promise<{ rows: Record<string, unknown>[] }> {
  try {
    return await work
  } catch (e) {
    if (e instanceof Error && /does not exist/.test(e.message)) return { rows: [] }
    throw e
  }
}

export function createMetricsRepo(query: QueryFn): MetricsRepo {
  const headline = [...HEADLINE_KINDS]
  const since = (s: Scope, now?: Date): string | null =>
    rangeStart(s.range, now)?.toISOString() ?? null

  return {
    async overview(scope, now) {
      const from = since(scope, now)
      const [exec, fresh, races, reads] = await Promise.all([
        query(
          `SELECT
             count(*) FILTER (WHERE ok)                                         AS txs,
             count(*) FILTER (WHERE NOT ok)                                     AS failed,
             coalesce(sum(${VALUE_USD}) FILTER (WHERE ok AND kind = ANY($3)), 0)  AS volume,
             coalesce(sum(${VALUE_USD}) FILTER (WHERE ok AND kind = 'lend'), 0)   AS lend,
             count(*) FILTER (WHERE ok AND kind = ANY($3) AND ${VALUE_USD} IS NULL) AS unvalued,
             count(DISTINCT account) FILTER (WHERE ok)                          AS wallets,
             count(*) FILTER (WHERE ok AND fee_sponsored)                       AS sponsored
           FROM usage_executions
           WHERE network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR submitted_at >= $2)`,
          [scope.network, from, headline]
        ),
        query(
          `SELECT count(*) AS n FROM (
             SELECT account, min(submitted_at) AS first_seen
             FROM usage_executions WHERE network = $1${onChain(scope)} AND ok GROUP BY account
           ) f
           WHERE $2::timestamptz IS NULL OR f.first_seen >= $2`,
          [scope.network, from]
        ),
        query(
          `SELECT count(*) AS n FROM agent_races
           WHERE network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR started_at >= $2)`,
          [scope.network, from]
        ),
        query(
          `SELECT
             count(*) FILTER (WHERE understood)     AS understood,
             count(*) FILTER (WHERE NOT understood) AS unreadable
           FROM intent_reads
           WHERE network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR read_at >= $2)`,
          [scope.network, from]
        ),
      ])
      const e = exec.rows[0] ?? {}
      const transactions = num(e['txs'])
      const failed = num(e['failed'])
      return {
        transactions,
        failed,
        successRate: transactions + failed === 0 ? null : transactions / (transactions + failed),
        volumeUsd: money(e['volume']),
        lendUsd: money(e['lend']),
        unvalued: num(e['unvalued']),
        wallets: num(e['wallets']),
        newWallets: num(fresh.rows[0]?.['n']),
        sponsored: num(e['sponsored']),
        intents: num(races.rows[0]?.['n']),
        reads: {
          understood: num(reads.rows[0]?.['understood']),
          unreadable: num(reads.rows[0]?.['unreadable']),
        },
      }
    },

    async series(scope, now = new Date()) {
      const from = since(scope, now)
      const { rows } = await query(
        `SELECT date_trunc('day', submitted_at AT TIME ZONE 'UTC')                AS day,
                count(*) FILTER (WHERE ok)                                         AS txs,
                count(*) FILTER (WHERE NOT ok)                                     AS failed,
                coalesce(sum(${VALUE_USD}) FILTER (WHERE ok AND kind = ANY($3)), 0)  AS volume,
                count(DISTINCT account) FILTER (WHERE ok)                          AS wallets
         FROM usage_executions
         WHERE network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR submitted_at >= $2)
         GROUP BY 1 ORDER BY 1`,
        [scope.network, from, headline]
      )
      return fillDays(
        rows.map((r) => ({
          day: day(r['day']),
          transactions: num(r['txs']),
          failed: num(r['failed']),
          volumeUsd: money(r['volume']),
          wallets: num(r['wallets']),
        })),
        rangeStart(scope.range, now),
        now
      )
    },

    async sponsorDays(scope, now = new Date()) {
      // Fees are paid on Stellar only.
      if ((scope.chain ?? 'all') !== 'all' && scope.chain !== 'stellar') return []
      const from = rangeStart(scope.range, now)
      const { rows } = await orEmpty(
        query(
          `SELECT day, stroops, count FROM sponsor_ledger
           WHERE account = $1 AND ($2::date IS NULL OR day >= $2::date)
           ORDER BY day`,
          [dayTotalKey(scope.network), from === null ? null : from.toISOString().slice(0, 10)]
        )
      )
      const byDay = new Map(
        rows.map((r) => [
          day(r['day']),
          { feesXlm: num(r['stroops']) / STROOPS_PER_XLM, transactions: num(r['count']) },
        ])
      )
      const first =
        from ?? (rows[0] === undefined ? null : new Date(`${day(rows[0]['day'])}T00:00:00Z`))
      if (first === null) return []
      const out: SponsorDay[] = []
      const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      for (let t = first.getTime(); t <= end; t += DAY_MS) {
        const key = new Date(t).toISOString().slice(0, 10)
        out.push({ day: key, ...(byDay.get(key) ?? { feesXlm: 0, transactions: 0 }) })
      }
      return out
    },

    async byKind(scope, now) {
      const { rows } = await query(
        `SELECT kind,
                count(*) FILTER (WHERE ok)                      AS txs,
                count(*) FILTER (WHERE NOT ok)                  AS failed,
                coalesce(sum(${VALUE_USD}) FILTER (WHERE ok), 0)  AS volume
         FROM usage_executions
         WHERE network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR submitted_at >= $2)
         GROUP BY kind ORDER BY volume DESC, txs DESC`,
        [scope.network, since(scope, now)]
      )
      return rows.map((r) => ({
        kind: String(r['kind']),
        transactions: num(r['txs']),
        failed: num(r['failed']),
        volumeUsd: money(r['volume']),
      }))
    },

    async pairs(scope, now) {
      const { rows } = await query(
        `SELECT ${CHAIN_OF} AS chain, asset_in, asset_out, count(*) AS txs,
                coalesce(sum(${VALUE_USD}), 0) AS volume
         FROM usage_executions
         WHERE network = $1${onChain(scope)} AND ok AND asset_in IS NOT NULL AND kind = ANY($3)
           AND ($2::timestamptz IS NULL OR submitted_at >= $2)
         GROUP BY 1, asset_in, asset_out ORDER BY volume DESC, txs DESC LIMIT 8`,
        [scope.network, since(scope, now), headline]
      )
      return rows.map((r) => ({
        chain: String(r['chain']),
        assetIn: String(r['asset_in']),
        assetOut: r['asset_out'] === null ? null : String(r['asset_out']),
        transactions: num(r['txs']),
        volumeUsd: money(r['volume']),
      }))
    },

    async byChain(scope, now = new Date()) {
      const from = since(scope, now)
      const where = `network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR submitted_at >= $2)`
      const [totals, days] = await Promise.all([
        query(
          `SELECT ${CHAIN_OF} AS chain,
                  count(*) FILTER (WHERE ok)                                          AS txs,
                  count(*) FILTER (WHERE NOT ok)                                      AS failed,
                  coalesce(sum(${VALUE_USD}) FILTER (WHERE ok AND kind = ANY($3)), 0)   AS volume,
                  count(DISTINCT account) FILTER (WHERE ok)                           AS wallets,
                  count(*) FILTER (WHERE ok AND kind = 'unknown')                     AS unknown,
                  count(*) FILTER (WHERE ok AND kind = ANY($3) AND ${VALUE_USD} IS NULL) AS unvalued
           FROM usage_executions WHERE ${where}
           GROUP BY 1 ORDER BY volume DESC, txs DESC, 1`,
          [scope.network, from, headline]
        ),
        query(
          `SELECT ${CHAIN_OF} AS chain, date_trunc('day', submitted_at AT TIME ZONE 'UTC') AS day,
                  coalesce(sum(${VALUE_USD}) FILTER (WHERE ok AND kind = ANY($3)), 0) AS volume
           FROM usage_executions WHERE ${where}
           GROUP BY 1, 2 ORDER BY 2`,
          [scope.network, from, headline]
        ),
      ])
      const start = rangeStart(scope.range, now)
      const firstDay =
        days.rows[0] === undefined ? null : new Date(`${day(days.rows[0]['day'])}T00:00:00Z`)
      return totals.rows.map((r) => {
        const chain = String(r['chain'])
        const points = days.rows
          .filter((d) => String(d['chain']) === chain)
          .map((d) => ({
            day: day(d['day']),
            transactions: 0,
            failed: 0,
            volumeUsd: money(d['volume']),
            wallets: 0,
          }))
        const transactions = num(r['txs'])
        const failed = num(r['failed'])
        return {
          chain,
          transactions,
          failed,
          successRate: transactions + failed === 0 ? null : transactions / (transactions + failed),
          volumeUsd: money(r['volume']),
          wallets: num(r['wallets']),
          unknown: num(r['unknown']),
          unvalued: num(r['unvalued']),
          // Every chain over the same days, so their lines can be read side by side.
          series: fillDays(points, start ?? firstDay, now).map((p) => ({
            day: p.day,
            value: p.volumeUsd,
          })),
        }
      })
    },

    async typesByChain(scope, now) {
      const { rows } = await query(
        `SELECT ${CHAIN_OF} AS chain, ${TYPE_SQL} AS type, count(*) AS txs,
                coalesce(sum(${VALUE_USD}), 0) AS volume
         FROM usage_executions
         WHERE network = $1${onChain(scope)} AND ok AND ($2::timestamptz IS NULL OR submitted_at >= $2)
         GROUP BY 1, 2 ORDER BY 1, txs DESC`,
        [scope.network, since(scope, now)]
      )
      return rows.map((r) => ({
        chain: String(r['chain']),
        type: String(r['type']),
        transactions: num(r['txs']),
        volumeUsd: money(r['volume']),
      }))
    },

    async venues(scope, now) {
      const { rows } = await query(
        `SELECT ${CHAIN_OF} AS chain, venue, count(*) AS txs, coalesce(sum(${VALUE_USD}), 0) AS volume
         FROM usage_executions
         WHERE network = $1${onChain(scope)} AND ok AND venue IS NOT NULL
           AND ($2::timestamptz IS NULL OR submitted_at >= $2)
         GROUP BY 1, 2 ORDER BY txs DESC, volume DESC LIMIT 10`,
        [scope.network, since(scope, now)]
      )
      return rows.map((r) => ({
        chain: String(r['chain']),
        venue: String(r['venue']),
        transactions: num(r['txs']),
        volumeUsd: money(r['volume']),
      }))
    },

    async nairaByChain(scope, now) {
      const from = since(scope, now)
      const [offRamps, form] = await Promise.all([
        // Off-ramp orders are mainnet only, and their table has no network column.
        scope.network !== 'mainnet'
          ? Promise.resolve({ rows: [] })
          : orEmpty(
              query(
                `SELECT chain, count(*) AS orders,
                        coalesce(sum(nullif(coalesce(paid_dest, estimated_dest), '')::numeric), 0) AS ngn
                 FROM weave_orders
                 WHERE status = 'paid' AND currency = 'NGN'
                   AND ($1::timestamptz IS NULL OR created_at >= $1)${onChain(scope)}
                 GROUP BY chain`,
                [from]
              )
            ),
        orEmpty(
          query(
            `SELECT count(*) AS orders, coalesce(sum(amount_ngn), 0) AS ngn
             FROM naira_orders
             WHERE network = $1${nairaOn(scope)} AND status = 'paid'
               AND ($2::timestamptz IS NULL OR created_at >= $2)`,
            [scope.network, from]
          )
        ),
      ])
      const byChain = new Map<string, NairaChainRow>()
      for (const r of offRamps.rows) {
        const chain = String(r['chain'])
        byChain.set(chain, { chain, orders: num(r['orders']), ngn: money(r['ngn']) })
      }
      const f = form.rows[0]
      if (f !== undefined && num(f['orders']) > 0) {
        const stellar = byChain.get('stellar') ?? { chain: 'stellar', orders: 0, ngn: 0 }
        byChain.set('stellar', {
          chain: 'stellar',
          orders: stellar.orders + num(f['orders']),
          ngn: money(stellar.ngn + num(f['ngn'])),
        })
      }
      return [...byChain.values()].sort((a, b) => b.ngn - a.ngn)
    },

    async offRamps(scope, now) {
      // Off-ramp orders are mainnet only, and their table has no network column.
      if (scope.network !== 'mainnet') return { byChain: [], byProvider: [], attention: [] }
      const from = since(scope, now)
      const inRange = `($1::timestamptz IS NULL OR created_at >= $1)${onChain(scope)}`
      const usd = `coalesce(sum(nullif(amount, '')::numeric) FILTER (WHERE status = 'paid'), 0)`
      const [chains, providers, attention] = await Promise.all([
        orEmpty(
          query(
            `SELECT chain, count(*) AS orders,
                    count(*) FILTER (WHERE deposit_hash IS NOT NULL) AS deposited,
                    count(*) FILTER (WHERE status = 'paid') AS paid,
                    ${usd} AS paid_usd,
                    coalesce(sum(nullif(coalesce(paid_dest, estimated_dest), '')::numeric)
                      FILTER (WHERE status = 'paid' AND currency = 'NGN'), 0) AS paid_ngn
             FROM weave_orders WHERE ${inRange}
             GROUP BY chain ORDER BY paid_usd DESC, orders DESC`,
            [from]
          )
        ),
        orEmpty(
          query(
            `SELECT coalesce(provider, 'weave') AS provider, count(*) AS orders,
                    count(*) FILTER (WHERE status = 'paid') AS paid, ${usd} AS paid_usd
             FROM weave_orders WHERE ${inRange}
             GROUP BY 1 ORDER BY paid_usd DESC, orders DESC`,
            [from]
          )
        ),
        orEmpty(
          query(
            `SELECT id, chain, coalesce(provider, 'weave') AS provider, status, provider_status,
                    amount, currency, estimated_dest, created_at, deposit_hash, institution_name,
                    right(account_identifier, 4) AS tail
             FROM weave_orders
             WHERE deposit_hash IS NOT NULL AND status NOT IN ('paid', 'refunded')${onChain(scope)}
             ORDER BY created_at LIMIT 50`
          )
        ),
      ])
      return {
        byChain: chains.rows.map((r) => ({
          chain: String(r['chain']),
          orders: num(r['orders']),
          deposited: num(r['deposited']),
          paid: num(r['paid']),
          paidUsd: money(r['paid_usd']),
          paidNgn: money(r['paid_ngn']),
        })),
        byProvider: providers.rows.map((r) => ({
          provider: String(r['provider']),
          orders: num(r['orders']),
          paid: num(r['paid']),
          paidUsd: money(r['paid_usd']),
        })),
        attention: attention.rows.map((r) => ({
          id: String(r['id']),
          chain: String(r['chain']),
          provider: String(r['provider']),
          status: String(r['status']),
          providerStatus: String(r['provider_status']),
          amount: String(r['amount']),
          currency: String(r['currency']),
          estimate: money(r['estimated_dest']),
          at: new Date(String(r['created_at'])).toISOString(),
          depositHash: String(r['deposit_hash']),
          institution: String(r['institution_name']),
          accountTail: String(r['tail']),
        })),
      }
    },

    async wallets(scope, now) {
      const { rows } = await query(
        `SELECT account, count(*) AS txs, coalesce(sum(${VALUE_USD}), 0) AS volume,
                min(submitted_at) AS first_seen, max(submitted_at) AS last_seen
         FROM usage_executions
         WHERE network = $1${onChain(scope)} AND ok AND ($2::timestamptz IS NULL OR submitted_at >= $2)
         GROUP BY account ORDER BY volume DESC, txs DESC, account LIMIT 10`,
        [scope.network, since(scope, now)]
      )
      return rows.map((r) => ({
        account: String(r['account']),
        transactions: num(r['txs']),
        volumeUsd: money(r['volume']),
        firstSeen: new Date(String(r['first_seen'])).toISOString(),
        lastSeen: new Date(String(r['last_seen'])).toISOString(),
      }))
    },

    async transactions(scope, filter, now) {
      const params = [
        scope.network,
        since(scope, now),
        filter.kind ?? null,
        filter.ok ?? null,
        filter.sponsored ?? null,
      ]
      const where = `network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR submitted_at >= $2)
         AND ($3::text IS NULL OR kind = $3)
         AND ($4::boolean IS NULL OR ok = $4)
         AND ($5::boolean IS NULL OR fee_sponsored = $5)`
      const [count, page] = await Promise.all([
        query(`SELECT count(*) AS n FROM usage_executions WHERE ${where}`, params),
        query(
          `SELECT id, chain, hash, account, kind, action, venue, ok, failure, fee_sponsored, submitted_at,
                  asset_in, asset_out, amount_in, ${VALUE_USD} AS volume_usd
           FROM usage_executions WHERE ${where}
           ORDER BY submitted_at DESC, id LIMIT $6 OFFSET $7`,
          [...params, filter.limit, filter.offset]
        ),
      ])
      return {
        total: num(count.rows[0]?.['n']),
        rows: page.rows.map((r) => ({
          id: String(r['id']),
          chain: String(r['chain'] ?? 'stellar'),
          hash: r['hash'] === null ? null : String(r['hash']),
          account: String(r['account']),
          kind: String(r['kind']),
          action: r['action'] === null || r['action'] === undefined ? null : String(r['action']),
          venue: r['venue'] === null || r['venue'] === undefined ? null : String(r['venue']),
          ok: r['ok'] === true,
          failure: r['failure'] === null ? null : String(r['failure']),
          feeSponsored: r['fee_sponsored'] === true,
          at: new Date(String(r['submitted_at'])).toISOString(),
          assetIn: r['asset_in'] === null ? null : String(r['asset_in']),
          assetOut: r['asset_out'] === null ? null : String(r['asset_out']),
          amountIn: r['amount_in'] === null ? null : String(r['amount_in']),
          volumeUsd: r['volume_usd'] === null ? null : money(r['volume_usd']),
        })),
      }
    },

    async agents(scope, now) {
      const params = [scope.network, since(scope, now)]
      const range = `r.network = $1${onChain(scope, 'r.')} AND ($2::timestamptz IS NULL OR r.started_at >= $2)`
      const [summary, agents, failures, executed] = await Promise.all([
        query(
          `SELECT count(*) AS races,
                  coalesce(sum(answered), 0) AS answered, coalesce(sum(agents), 0) AS asked,
                  count(*) FILTER (WHERE outcome = 'no_agent_answered') AS no_answer,
                  count(*) FILTER (WHERE unanimous) AS unanimous,
                  count(*) FILTER (WHERE unanimous IS NOT NULL) AS judged,
                  percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS p50,
                  percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95
           FROM agent_races r WHERE ${range}`,
          params
        ),
        query(
          `SELECT p.agent, max(p.model) AS model, count(*) AS races,
                  count(*) FILTER (WHERE p.ok) AS answered,
                  count(*) FILTER (WHERE p.won) AS wins,
                  percentile_cont(0.5) WITHIN GROUP (ORDER BY p.latency_ms) FILTER (WHERE p.ok) AS p50,
                  percentile_cont(0.95) WITHIN GROUP (ORDER BY p.latency_ms) FILTER (WHERE p.ok) AS p95
           FROM agent_proposals p JOIN agent_races r ON r.id = p.race_id
           WHERE ${range} GROUP BY p.agent ORDER BY races DESC, p.agent`,
          params
        ),
        query(
          `SELECT coalesce(p.failure, 'unknown') AS reason, count(*) AS n
           FROM agent_proposals p JOIN agent_races r ON r.id = p.race_id
           WHERE ${range} AND NOT p.ok GROUP BY 1 ORDER BY n DESC`,
          params
        ),
        query(
          `SELECT r.winner AS agent, count(*) AS n, coalesce(sum(${VALUE_USD}), 0) AS usd
           FROM usage_executions e JOIN agent_races r ON r.id = e.race_id
           WHERE e.network = $1${onChain(scope, 'e.')} AND e.ok AND r.winner IS NOT NULL
             AND ($2::timestamptz IS NULL OR e.submitted_at >= $2)
           GROUP BY r.winner`,
          params
        ),
      ])
      const s = summary.rows[0] ?? {}
      const asked = num(s['asked'])
      const judged = num(s['judged'])
      const byAgent = new Map(executed.rows.map((r) => [String(r['agent']), r]))
      const round = (v: unknown): number | null => (maybe(v) === null ? null : Math.round(num(v)))
      return {
        races: num(s['races']),
        answerRate: asked === 0 ? null : num(s['answered']) / asked,
        noAnswer: num(s['no_answer']),
        unanimousRate: judged === 0 ? null : num(s['unanimous']) / judged,
        p50Ms: round(s['p50']),
        p95Ms: round(s['p95']),
        executed: {
          count: executed.rows.reduce((t, r) => t + num(r['n']), 0),
          usd: money(executed.rows.reduce((t, r) => t + num(r['usd']), 0)),
        },
        agents: agents.rows.map((r) => ({
          agent: String(r['agent']),
          executed: num(byAgent.get(String(r['agent']))?.['n']),
          executedUsd: money(byAgent.get(String(r['agent']))?.['usd']),
          model: r['model'] === null ? null : String(r['model']),
          races: num(r['races']),
          answered: num(r['answered']),
          wins: num(r['wins']),
          p50Ms: round(r['p50']),
          p95Ms: round(r['p95']),
        })),
        failures: failures.rows.map((r) => ({ reason: String(r['reason']), count: num(r['n']) })),
      }
    },

    async intents(scope, now) {
      const from = since(scope, now)
      const [types, rules, reads] = await Promise.all([
        query(
          `SELECT intent_type AS type, count(*) AS n FROM agent_races
           WHERE network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR started_at >= $2)
           GROUP BY 1 ORDER BY n DESC`,
          [scope.network, from]
        ),
        orEmpty(
          query(
            `SELECT status, count(*) AS n FROM standing_rules
             WHERE network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR created_at >= $2)
             GROUP BY 1 ORDER BY n DESC`,
            [scope.network, from]
          )
        ),
        query(
          `SELECT count(*) FILTER (WHERE understood) AS understood,
                  count(*) FILTER (WHERE NOT understood) AS unreadable
           FROM intent_reads
           WHERE network = $1${onChain(scope)} AND ($2::timestamptz IS NULL OR read_at >= $2)`,
          [scope.network, from]
        ),
      ])
      return {
        byType: types.rows.map((r) => ({ type: String(r['type']), count: num(r['n']) })),
        rules: rules.rows.map((r) => ({ status: String(r['status']), count: num(r['n']) })),
        reads: {
          understood: num(reads.rows[0]?.['understood']),
          unreadable: num(reads.rows[0]?.['unreadable']),
        },
      }
    },

    async naira(scope, now) {
      const from = since(scope, now)
      const params = [scope.network, from]
      const inRange = `network = $1${nairaOn(scope)} AND ($2::timestamptz IS NULL OR created_at >= $2)`
      const [status, coin, cashed, attention] = await Promise.all([
        query(
          `SELECT status, count(*) AS n,
                  count(*) FILTER (WHERE payment_hash IS NOT NULL) AS sent,
                  coalesce(sum(amount_ngn), 0) AS ngn
           FROM naira_orders WHERE ${inRange} GROUP BY status ORDER BY n DESC`,
          params
        ),
        query(
          `SELECT coin, count(*) AS orders,
                  count(*) FILTER (WHERE status = 'paid') AS paid,
                  coalesce(sum(amount_ngn) FILTER (WHERE status = 'paid'), 0) AS paid_ngn
           FROM naira_orders WHERE ${inRange} GROUP BY coin ORDER BY orders DESC`,
          params
        ),
        query(
          `SELECT count(*) FILTER (WHERE ok) AS n,
                  coalesce(sum(${VALUE_USD}) FILTER (WHERE ok), 0) AS usd,
                  count(*) FILTER (WHERE ok AND ${VALUE_USD} IS NULL) AS unvalued
           FROM usage_executions
           WHERE network = $1${onChain(scope)} AND kind = 'offramp'
             AND ($2::timestamptz IS NULL OR submitted_at >= $2)`,
          params
        ),
        query(
          `SELECT id, created_at, status, coin, amount_xlm AS amount, amount_ngn, bank_name,
                  right(account_number, 4) AS tail, payment_hash
           FROM naira_orders
           WHERE network = $1${nairaOn(scope)} AND payment_hash IS NOT NULL AND status <> 'paid'
           ORDER BY created_at LIMIT 50`,
          [scope.network]
        ),
      ])

      const byStatus = status.rows.map((r) => ({
        status: String(r['status']),
        count: num(r['n']),
        sent: num(r['sent']),
        ngn: money(r['ngn']),
      }))
      const paidRow = byStatus.find((s) => s.status === 'paid')
      return {
        orders: byStatus.reduce((total, s) => total + s.count, 0),
        paid: { count: paidRow?.count ?? 0, ngn: paidRow?.ngn ?? 0 },
        cashedOut: {
          count: num(cashed.rows[0]?.['n']),
          usd: money(cashed.rows[0]?.['usd']),
          unvalued: num(cashed.rows[0]?.['unvalued']),
        },
        byStatus,
        byCoin: coin.rows.map((r) => ({
          coin: String(r['coin']),
          orders: num(r['orders']),
          paid: num(r['paid']),
          paidNgn: money(r['paid_ngn']),
        })),
        attention: attention.rows.map((r) => ({
          id: String(r['id']),
          at: new Date(String(r['created_at'])).toISOString(),
          status: String(r['status']),
          coin: String(r['coin']),
          amount: String(r['amount']),
          amountNgn: money(r['amount_ngn']),
          bankName: String(r['bank_name']),
          accountTail: String(r['tail']),
          paymentHash: String(r['payment_hash']),
        })),
      }
    },

    async waitlist() {
      const { rows } = await query(
        `SELECT status, count(*) AS n FROM waitlist_signups GROUP BY status`
      )
      const counts: WaitlistCounts = { pending: 0, accepted: 0, rejected: 0 }
      for (const r of rows) {
        const status = String(r['status'])
        if (status === 'pending' || status === 'accepted' || status === 'rejected') {
          counts[status] = num(r['n'])
        }
      }
      return counts
    },
  }
}

const QUERY_TIMEOUT_MS = 8_000

/** The production repository over the shared pool, with a bound on every statement. */
export async function getMetricsRepo(): Promise<MetricsRepo | undefined> {
  if (!databaseConfigured()) return undefined
  // The log's tables are made on first use; make sure they are there before reading them.
  await getAnalyticsRepo()
  // The payouts table and its `coin` column are made on first use too. Without
  // this the dashboard could read them before the first order had ever run,
  // and report a missing column as an empty report.
  await getNairaOrderRepo().catch((e: unknown) => reportError('admin/naira-schema', e))
  const pool = getPool()
  return createMetricsRepo(async (sql, params) => {
    const result = await withTimeout(pool.query(sql, params), QUERY_TIMEOUT_MS)
    return { rows: result.rows as Record<string, unknown>[] }
  })
}
