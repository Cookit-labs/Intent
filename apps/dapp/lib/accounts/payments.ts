import {
  AccountError,
  WebAuthnError,
  readAssertion,
  type AccountProblem,
  type AssertionJson,
  type ChainAccountAdapter,
} from '@intent/accounts'
import { activeNetwork, stellarNetwork } from '@intent/config'
import { Asset } from '@stellar/stellar-sdk'

import { resolveRecipient } from '../names/resolve'
import { assertCanReceive, resolutionFailure } from '../send/prepare'
import { openSmartAccount } from '../sponsor/open-account'
import { recordSponsoredBuild, sponsorSmartAccount } from '../sponsor/smart-account'
import { sponsorAccount } from '../sponsor/sponsor'
import { fromBaseUnits, resolveAsset, toBaseUnits, type ClassicAsset } from '../swap/assets'
import {
  FAILURE_MESSAGES,
  submitSignedSwap,
  transactionHashOf,
  type SubmitResult,
} from '../swap/submit'
import { relyingParty } from './chain'
import type { AccountStore, Payment, SmartAccount } from './store'

/** How long an approval sheet may stay open. The approval itself runs out at about the same time. */
const PAYMENT_SECONDS = 4 * 60
/** After this a sent payment that never showed up can't show up any more. */
const LOST_AFTER_MS = 2 * 60 * 1000

const BUSY = 'Too many payments are going out right now. Nothing was sent. Try again in a moment.'
const LATE = 'That took too long, so nothing was sent. Please try again.'

const PROBLEMS: Record<AccountProblem, string> = {
  daily_limit: 'That is more than your daily limit allows. Nothing was sent.',
  payment_limit: 'That is more than your limit for one payment. Nothing was sent.',
  no_limit: "Your account can't send this asset yet. Nothing was sent.",
  needs_two_keys: 'This account needs both of its keys, and this version of the app has only one.',
  approval_expired: LATE,
  refused: "The network didn't accept this payment. Nothing was sent.",
}

const SPONSOR_REFUSALS: Partial<Record<string, string>> = {
  busy: BUSY,
  daily_budget: 'Intent has paid all the network fees it can today. Try again tomorrow.',
  account_count_cap: 'You have reached the number of payments for today. Try again tomorrow.',
  account_fee_cap: 'You have reached the number of payments for today. Try again tomorrow.',
}
const sponsorRefusal = (reason: string) =>
  SPONSOR_REFUSALS[reason] ?? "Intent can't send payments right now. Nothing was sent."

/** Something to tell the person. Nothing was sent. */
export class PaymentRefused extends Error {
  override name = 'PaymentRefused'
}

const contractOf = (asset: ClassicAsset) =>
  (asset.issuer === undefined ? Asset.native() : new Asset(asset.code, asset.issuer)).contractId(
    stellarNetwork.networkPassphrase
  )

export interface Services {
  store: AccountStore
  accounts: ChainAccountAdapter
}

/** What a transfer needs to be possible. Everything is read again here, never taken from the app. */
async function checkedTransfer(body: Record<string, unknown>) {
  const { asset: symbol, amount, to } = body
  if (typeof symbol !== 'string' || typeof amount !== 'string' || typeof to !== 'string') {
    throw new PaymentRefused('The payment is missing its asset, amount or recipient.')
  }
  const asset = resolveAsset(symbol)
  if (asset === undefined) throw new PaymentRefused(`Intent can't send ${symbol}.`)
  let units: bigint
  try {
    units = BigInt(toBaseUnits(amount))
  } catch {
    throw new PaymentRefused("That amount can't be sent.")
  }
  if (units <= BigInt(0)) throw new PaymentRefused('The amount must be more than zero.')

  try {
    const recipient = await resolveRecipient(to)
    // A smart account's payment has nowhere to put a memo, and without one an exchange keeps it.
    if (recipient.memo !== undefined || (await needsMemo(recipient.address))) {
      throw new PaymentRefused(
        "That address needs a memo, which Intent accounts can't add yet. Nothing was sent."
      )
    }
    await assertCanReceive(recipient, {
      code: asset.code,
      ...(asset.issuer === undefined ? {} : { issuer: asset.issuer }),
    })
    return { asset, units, to: recipient.address }
  } catch (e) {
    if (e instanceof PaymentRefused) throw e
    throw new PaymentRefused(resolutionFailure(e).error)
  }
}

/** SEP-29: an account, usually an exchange's, that says a payment without a memo would be lost. */
async function needsMemo(address: string): Promise<boolean> {
  const url = `${stellarNetwork.horizonUrl}/accounts/${address}/data/config.memo_required`
  const response = await fetch(url, { cache: 'no-store' })
  if (response.status === 404) return false
  if (!response.ok) throw new Error('The recipient could not be checked')
  return true
}

/** Builds a transfer for the owner to approve, opening the account first if this is its first one. */
export async function buildTransfer(
  { store, accounts }: Services,
  account: SmartAccount,
  body: Record<string, unknown>
): Promise<{ envelope: string; payload: string }> {
  const { asset, units, to } = await checkedTransfer(body)
  const payer = sponsorAccount()
  if (payer === undefined) throw new PaymentRefused(sponsorRefusal('no_sponsor'))
  const contract = contractOf(asset)

  const held = await accounts.balance(account.address, contract)
  if (held < units) {
    const has = Number(fromBaseUnits(held.toString()))
    throw new PaymentRefused(`You have ${has} ${asset.code}, which is less than this payment.`)
  }
  if (!(await accounts.isDeployed(account.address))) {
    const opened = await openSmartAccount(
      await accounts.buildDeploy(account.publicKey, payer),
      account.address
    )
    if (!opened.ok) throw new PaymentRefused(sponsorRefusal(opened.reason))
    await store.markDeployed(account.address)
  }

  const limit = await accounts.limit(account.address, contract)
  if (limit === undefined) throw new PaymentRefused(PROBLEMS.no_limit)
  if (units > limit.perPaymentUnits) throw new PaymentRefused(PROBLEMS.payment_limit)
  if (units > limit.dailyUnits - limit.spentUnits) throw new PaymentRefused(PROBLEMS.daily_limit)

  try {
    const built = await accounts.buildTransfer(
      account.address,
      { asset: contract, units, to },
      payer
    )
    const envelope = await store.addPayment({
      userId: account.userId,
      network: activeNetwork(),
      account: account.address,
      ...built,
      expiresAt: new Date(Date.now() + PAYMENT_SECONDS * 1000),
    })
    return { envelope, payload: built.payload }
  } catch (e) {
    if (e instanceof AccountError) throw new PaymentRefused(PROBLEMS[e.problem])
    throw e
  }
}

export type Outcome =
  | { ok: true; hash: string; explorerUrl: string }
  /** `unconfirmed` means it may still go through. Any other reason is final. */
  | { ok: false; reason: string; message: string }

const refused = (reason: string, message: string): Outcome => ({ ok: false, reason, message })
const UNCONFIRMED = refused('unconfirmed', FAILURE_MESSAGES.unconfirmed)
const sent = (hash: string): Outcome => ({
  ok: true,
  hash,
  explorerUrl: `${stellarNetwork.blockExplorerUrl}/tx/${hash}`,
})

/** What became of a payment that was already on its way. */
async function lookUp(store: AccountStore, payment: Payment): Promise<Outcome> {
  const settle = async (outcome: Outcome) => {
    await store.settlePayment(payment.id, JSON.stringify(outcome))
    return outcome
  }
  if (payment.hash !== undefined) {
    const response = await fetch(`${stellarNetwork.horizonUrl}/transactions/${payment.hash}`, {
      cache: 'no-store',
    }).catch(() => undefined)
    if (response?.ok === true) {
      const { successful } = (await response.json()) as { successful?: boolean }
      return settle(
        successful === true ? sent(payment.hash) : refused('rejected', PROBLEMS.refused)
      )
    }
    if (response?.status !== 404) return UNCONFIRMED
  }
  const sentAt = payment.sentAt?.getTime() ?? 0
  return Date.now() - sentAt > LOST_AFTER_MS ? settle(refused('expired', LATE)) : UNCONFIRMED
}

/** Sends an approved payment once. Asking again only ever tells what became of it. */
export async function submitPayment(
  { store, accounts }: Services,
  account: SmartAccount,
  payment: Payment,
  credential: AssertionJson,
  /** Hears what the network said to the one time it went out. */
  onSubmitted: (result: SubmitResult, signedXdr: string) => Promise<void> = async () => {}
): Promise<Outcome> {
  if (payment.result !== undefined) return JSON.parse(payment.result) as Outcome
  if (payment.sentAt !== undefined) return lookUp(store, payment)
  if (payment.expiresAt.getTime() <= Date.now()) return refused('expired', LATE)
  if (credential.id !== account.credentialId) {
    return refused('wrong_passkey', "That passkey doesn't open this account.")
  }

  let assertion
  try {
    assertion = readAssertion(credential, payment.payload, account.publicKey, relyingParty())
  } catch (e) {
    if (!(e instanceof WebAuthnError)) throw e
    return refused('wrong_passkey', "We couldn't confirm your passkey. Nothing was sent.")
  }
  const payer = sponsorAccount()
  if (payer === undefined) return refused('no_sponsor', sponsorRefusal('no_sponsor'))
  if (!(await store.claimPayment(payment.id))) return UNCONFIRMED

  let sponsored
  try {
    const envelope = await accounts.complete(payment.state, assertion, payer)
    await recordSponsoredBuild(envelope, account.address)
    sponsored = await sponsorSmartAccount(envelope, account.address)
  } catch (e) {
    await store.unclaimPayment(payment.id)
    if (e instanceof AccountError) return refused(e.problem, PROBLEMS[e.problem])
    throw e
  }
  if (!sponsored.ok) {
    await store.unclaimPayment(payment.id)
    return refused(sponsored.reason, sponsorRefusal(sponsored.reason))
  }

  const hash = transactionHashOf(sponsored.xdr)
  if (!(await store.sendingAs(payment.id, hash))) {
    await sponsored.release()
    return refused('expired', LATE)
  }
  const result = await submitSignedSwap(sponsored.xdr)
  await onSubmitted(result, sponsored.xdr)
  // Without a verdict it may still land and use up its number, so the turn is left to run out.
  if (!result.ok && (result.reason === 'unconfirmed' || result.reason === 'network_error')) {
    return UNCONFIRMED
  }
  await sponsored.release()
  const outcome = result.ok
    ? sent(result.hash)
    : refused(result.reason, FAILURE_MESSAGES[result.reason])
  await store.settlePayment(payment.id, JSON.stringify(outcome))
  return outcome
}

/** What an account holds, in dollars. Undefined when something in it has no live price. */
export async function balanceUsd(
  accounts: ChainAccountAdapter,
  address: string,
  prices: Record<string, { usd: number; source: string }>
): Promise<string | undefined> {
  let total = 0
  for (const symbol of ['USDC', 'XLM']) {
    const asset = resolveAsset(symbol)
    if (asset === undefined) continue
    const held = Number(
      fromBaseUnits((await accounts.balance(address, contractOf(asset))).toString())
    )
    if (held === 0) continue
    const price = prices[symbol]
    if (price === undefined || (price.source === 'fallback' && symbol !== 'USDC')) return undefined
    total += held * price.usd
  }
  // Rounded down, so it never shows money that isn't there.
  return (Math.floor(total * 100) / 100).toFixed(2)
}
