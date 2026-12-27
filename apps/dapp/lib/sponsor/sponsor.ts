import {
  activeNetwork,
  parseStellarNetwork,
  stellarNetwork,
  type StellarNetworkName,
} from '@intent/config'
import { Keypair } from '@stellar/stellar-sdk'

import { databaseConfigured } from '../server/db'
import { getSponsorLedger, type DayUsage, type SponsorLedger } from '../server/sponsor-ledger'
import {
  budgetLimits,
  budgetRefusal,
  dayOf,
  describeBudget,
  type BudgetLimits,
  type BudgetRefusal,
  type BudgetReport,
} from './budget'
import { sponsorFee } from './fee-bump'

/**
 * The server-side half of fee sponsorship.
 *
 * A sponsor is a secret key in the environment. When one is set, every
 * signed transaction that reaches a submit route is wrapped in a fee-bump
 * the sponsor pays for; when none is set, nothing changes. The rule for
 * anything in between — a key that will not parse, an account that cannot
 * be funded, a bump that cannot be made, a day's budget already spent — is
 * that the user's transaction still goes out paying its own fee, exactly as
 * before sponsorship existed. Sponsorship removes a cost; it must never add
 * a failure.
 *
 * The budget is what bounds the key. Each fee is capped in `fee-bump.ts`,
 * but a thousand small fees drain an account as surely as one large one, so
 * a day's total and any one account's count are capped too, in a ledger
 * the submit routes share through Postgres. No ledger configured means no
 * sponsorship: a key with no book to bound it is a balance anyone can drain
 * a bump at a time, and a deployment in that state is misconfigured, not
 * generous. A ledger that is configured and momentarily unreachable is the
 * other case, handled below.
 *
 * Testnet only in one respect: an unfunded sponsor account is created
 * through friendbot on first use, so a fresh deployment does not need a
 * hand-funded key before it can pay. Mainnet has no friendbot and nothing
 * here funds anything there — an unfunded sponsor is reported as such, and
 * the user's transaction pays its own fee.
 */

const ENV_KEY = 'SPONSOR_SECRET_KEY'

type Env = Record<string, string | undefined>

/**
 * The secret key that pays fees on a network. `SPONSOR_SECRET_KEY_TESTNET` and
 * `SPONSOR_SECRET_KEY_MAINNET` each serve their own network. The plain
 * `SPONSOR_SECRET_KEY` serves the deployment's default network and no other:
 * a key set before there were two networks must not start paying on the one it
 * was never funded for.
 */
export function sponsorKey(
  env: Env = process.env,
  network: StellarNetworkName = activeNetwork()
): string | undefined {
  const named = env[`${ENV_KEY}_${network.toUpperCase()}`]?.trim()
  if (named !== undefined && named !== '') return named

  const deploymentDefault = parseStellarNetwork(
    env['NEXT_PUBLIC_STELLAR_NETWORK'] ?? process.env['NEXT_PUBLIC_STELLAR_NETWORK']
  )
  if (network !== deploymentDefault) return undefined

  const plain = env[ENV_KEY]?.trim()
  return plain === undefined || plain === '' ? undefined : plain
}

export function sponsorConfigured(
  env: Env = process.env,
  network: StellarNetworkName = activeNetwork()
): boolean {
  return sponsorKey(env, network) !== undefined
}

/**
 * Which account will pay the fee of a transaction submitted through the app.
 * The sponsor only when it can actually sponsor: a key with no ledger
 * configured pays for nothing (see `sponsorForSubmission`), and a preview
 * saying otherwise would be contradicted at submit.
 */
export function feePaidBy(
  env: Env = process.env,
  network: StellarNetworkName = activeNetwork()
): 'sponsor' | 'account' {
  return sponsorConfigured(env, network) && databaseConfigured(env) ? 'sponsor' : 'account'
}

/** The sponsor's public key, when one is configured and parses. */
export function sponsorAccount(
  env: Env = process.env,
  network: StellarNetworkName = activeNetwork()
): string | undefined {
  const key = sponsorKey(env, network)
  if (key === undefined) return undefined
  try {
    return Keypair.fromSecret(key).publicKey()
  } catch {
    return undefined
  }
}

export interface SponsorForSubmissionOptions {
  env?: Env
  fetchImpl?: typeof fetch
  horizonUrl?: string
  friendbotUrl?: string
  maxFeeStroops?: bigint
  /** The day's ledger; the Postgres one when absent. */
  ledger?: SponsorLedger
  now?: Date
}

export type SponsoredSubmission =
  | { xdr: string; sponsored: true; feeStroops: string }
  | { xdr: string; sponsored: false; reason?: string }

let warnedLedgerUnreachable = false

/** Said once in the log, then quiet until the process restarts. */
function warnLedgerUnreachable(e: unknown): void {
  if (warnedLedgerUnreachable) return
  warnedLedgerUnreachable = true
  console.warn(
    `[sponsor-ledger] database unreachable, sponsoring without a budget: ${
      e instanceof Error ? e.message : String(e)
    }`
  )
}

/**
 * Whether today has room for this fee, keeping it on the books when it does,
 * and naming the limit it went over when it does not.
 *
 * Reserved first and judged on the result, rather than checked and then
 * recorded: two submissions racing for the last of the budget would each
 * pass a check, but each sees the total its own reservation produced, and
 * the one that went over gives it back.
 *
 * A ledger that cannot be reached is an allow. Sponsorship must never add a
 * failure, and that includes its own bookkeeping failing; a database blip
 * should cost the budget its accuracy for a moment, not cost users their
 * fees. The one exception is a release that fails after a reservation went
 * over: the day stays over-counted, which is the safe direction for a cap,
 * and the refusal stands.
 */
export async function commitToBudget(
  account: string,
  feeStroops: bigint,
  limits: BudgetLimits,
  now: Date,
  ledger: SponsorLedger | undefined
): Promise<BudgetRefusal | undefined> {
  const day = dayOf(now)
  let book: SponsorLedger
  let after: DayUsage
  try {
    book = ledger ?? (await getSponsorLedger())
    after = await book.record(day, account, feeStroops)
  } catch (e) {
    warnLedgerUnreachable(e)
    return undefined
  }

  const refusal = budgetRefusal(after, limits)
  if (refusal === undefined) return undefined

  try {
    await book.release(day, account, feeStroops)
  } catch (e) {
    warnLedgerUnreachable(e)
  }
  return refusal
}

/** Gives back a fee that was reserved for a transaction that never went out. */
export async function returnToBudget(
  account: string,
  feeStroops: bigint,
  now: Date,
  ledger: SponsorLedger | undefined
): Promise<void> {
  try {
    await (ledger ?? (await getSponsorLedger())).release(dayOf(now), account, feeStroops)
  } catch (e) {
    warnLedgerUnreachable(e)
  }
}

/**
 * Makes sure the sponsor account exists on the ledger, funding it from
 * friendbot if it does not and the network has one. Throws when the account
 * can neither be found nor funded; the caller then submits unsponsored.
 */
async function ensureFunded(
  account: string,
  doFetch: typeof fetch,
  horizonUrl: string,
  friendbotUrl: string | undefined
): Promise<void> {
  const res = await doFetch(`${horizonUrl}/accounts/${account}`, {
    headers: { Accept: 'application/json' },
  })
  if (res.ok) return
  if (res.status !== 404) throw new Error(`Horizon ${res.status}`)
  // No friendbot on mainnet. The account stays unfunded, and that is a
  // reason to submit unsponsored — never a reason to reach for a faucet.
  if (friendbotUrl === undefined) throw new Error('sponsor account is unfunded')
  const funded = await doFetch(`${friendbotUrl}/?addr=${encodeURIComponent(account)}`)
  if (!funded.ok) throw new Error(`Friendbot ${funded.status}`)
}

export async function sponsorForSubmission(
  signedXdr: string,
  account: string,
  options: SponsorForSubmissionOptions = {}
): Promise<SponsoredSubmission> {
  const env = options.env ?? process.env
  const key = sponsorKey(env)
  if (key === undefined) return { xdr: signedXdr, sponsored: false }

  let sponsor: Keypair
  try {
    sponsor = Keypair.fromSecret(key)
  } catch {
    return { xdr: signedXdr, sponsored: false, reason: 'invalid_sponsor_key' }
  }

  try {
    await ensureFunded(
      sponsor.publicKey(),
      options.fetchImpl ?? fetch,
      options.horizonUrl ?? stellarNetwork.horizonUrl,
      options.friendbotUrl ?? stellarNetwork.friendbotUrl
    )
  } catch {
    return { xdr: signedXdr, sponsored: false, reason: 'sponsor_unfunded' }
  }

  const bumped = sponsorFee(signedXdr, account, {
    sponsor,
    passphrase: stellarNetwork.networkPassphrase,
    ...(options.maxFeeStroops !== undefined ? { maxFeeStroops: options.maxFeeStroops } : {}),
  })
  if (!bumped.ok) return { xdr: signedXdr, sponsored: false, reason: bumped.reason }

  // The budget needs a ledger, and "not configured" is not "unreachable".
  // Unreachable is a blip `commitToBudget` rides out, sponsoring without the
  // books and warning once; not configured is a deployment error, and the
  // key stays unspent until it is fixed. An injected ledger is a ledger.
  if (options.ledger === undefined && !databaseConfigured(env)) {
    return { xdr: signedXdr, sponsored: false, reason: 'no_ledger' }
  }

  // Checked after the bump is built rather than before, because the fee the
  // budget has to hold is the one the bump names, and the bump is the only
  // place it is computed. Building one is local and costs nothing.
  const refusal = await commitToBudget(
    account,
    BigInt(bumped.feeStroops),
    budgetLimits(env),
    options.now ?? new Date(),
    options.ledger
  )
  if (refusal !== undefined) return { xdr: signedXdr, sponsored: false, reason: 'budget' }

  return { xdr: bumped.xdr, sponsored: true, feeStroops: bumped.feeStroops }
}

/**
 * Today's budget and how much of it is spent, for `GET /api/sponsor`.
 * Undefined when the ledger cannot be reached: the route answers what it
 * can rather than failing over a number that is only informational.
 */
export async function sponsorBudgetToday(
  options: { env?: Env; ledger?: SponsorLedger; now?: Date } = {}
): Promise<BudgetReport | undefined> {
  const day = dayOf(options.now ?? new Date())
  try {
    const book = options.ledger ?? (await getSponsorLedger())
    return describeBudget(day, await book.usage(day), budgetLimits(options.env ?? process.env))
  } catch {
    return undefined
  }
}
