import type { DayUsage } from '../server/sponsor-ledger'

/**
 * The sponsor's daily budget: how much it will pay in a day, and how many
 * times for any one account.
 *
 * A sponsor key is a balance anyone can drain by submitting, so the cap on
 * a single fee (`fee-bump.ts`) is not enough on its own; a thousand small
 * fees empty an account as surely as one large one. Pure functions, so the
 * arithmetic is pinned without a key or a transaction.
 */

export const DEFAULT_DAILY_BUDGET_XLM = 50
export const DEFAULT_DAILY_PER_ACCOUNT = 20
export const DEFAULT_DAILY_PER_ACCOUNT_XLM = 5

const STROOPS_PER_XLM = 10_000_000

type Env = Record<string, string | undefined>

export interface BudgetLimits {
  dailyStroops: bigint
  perAccount: number
  /** What any one account may have paid for it in a day. Only smart accounts have this limit. */
  perAccountStroops?: bigint
}

/** Which of the day's limits a reservation went over. */
export type BudgetRefusal = 'daily_budget' | 'account_fee_cap' | 'account_count_cap'

function readXlm(raw: string | undefined, fallback: bigint): bigint {
  const xlm = raw?.trim()
  if (xlm === undefined || xlm === '') return fallback
  const parsed = Number(xlm)
  return Number.isFinite(parsed) && parsed >= 0
    ? BigInt(Math.round(parsed * STROOPS_PER_XLM))
    : fallback
}

/**
 * `SPONSOR_DAILY_BUDGET_XLM` and `SPONSOR_DAILY_PER_ACCOUNT`, with the
 * defaults for anything unset or unreadable. Zero is read as zero: a budget
 * of nothing sponsors nothing, which is a way to switch sponsorship off
 * without removing the key.
 */
export function budgetLimits(env: Env = process.env): BudgetLimits {
  const dailyStroops = readXlm(
    env['SPONSOR_DAILY_BUDGET_XLM'],
    BigInt(DEFAULT_DAILY_BUDGET_XLM * STROOPS_PER_XLM)
  )

  let perAccount = DEFAULT_DAILY_PER_ACCOUNT
  const count = env['SPONSOR_DAILY_PER_ACCOUNT']?.trim()
  if (count !== undefined && /^\d+$/.test(count)) perAccount = Number(count)

  return { dailyStroops, perAccount }
}

/**
 * The same limits, plus `SPONSOR_DAILY_PER_ACCOUNT_XLM`: a smart account
 * cannot fall back to paying its own fee, so what one can cost is bounded too.
 */
export function smartAccountLimits(env: Env = process.env): BudgetLimits {
  return {
    ...budgetLimits(env),
    perAccountStroops: readXlm(
      env['SPONSOR_DAILY_PER_ACCOUNT_XLM'],
      BigInt(DEFAULT_DAILY_PER_ACCOUNT_XLM * STROOPS_PER_XLM)
    ),
  }
}

/** The UTC calendar day, which is the day the ledger keys on. */
export function dayOf(now: Date): string {
  return now.toISOString().slice(0, 10)
}

/**
 * Whether the day, with a fee just reserved on it, is still within budget.
 * Judged after the reservation rather than before, so the reservation can
 * be the atomic step and this the plain comparison.
 */
export function withinBudget(usage: DayUsage, limits: BudgetLimits): boolean {
  return budgetRefusal(usage, limits) === undefined
}

/** The limit the day went over with this reservation on it, if any. */
export function budgetRefusal(usage: DayUsage, limits: BudgetLimits): BudgetRefusal | undefined {
  if (usage.totalStroops > limits.dailyStroops) return 'daily_budget'
  if (usage.accountCount > limits.perAccount) return 'account_count_cap'
  if (limits.perAccountStroops !== undefined && usage.accountStroops > limits.perAccountStroops) {
    return 'account_fee_cap'
  }
  return undefined
}

export interface BudgetReport {
  day: string
  spentXlm: number
  budgetXlm: number
  submissions: number
  perAccount: number
}

/** The day's use in XLM, for `GET /api/sponsor`. */
export function describeBudget(day: string, usage: DayUsage, limits: BudgetLimits): BudgetReport {
  return {
    day,
    spentXlm: Number(usage.totalStroops) / STROOPS_PER_XLM,
    budgetXlm: Number(limits.dailyStroops) / STROOPS_PER_XLM,
    submissions: usage.totalCount,
    perAccount: limits.perAccount,
  }
}
