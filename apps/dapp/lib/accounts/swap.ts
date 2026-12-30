import { applySlippage, type ClassicAsset } from '../swap/assets'
import { aquariusCall } from '../swap/build-aquarius'
import { soroswapCall } from '../swap/build-soroban'
import { activeSources, bestQuote, type QuoteSource, type SwapQuote } from '../swap/quote'
import { checkSlippageBps } from '../swap/slippage'
import { createAquariusQuoter } from '../swap/sources/aquarius-quoter'
import { createSoroswapQuoter } from '../swap/sources/soroswap-quoter'
import { heldAssets } from './holdings'
import { PaymentRefused, buildPayment, type Services } from './payments'
import type { SmartAccount } from './store'

/**
 * The exchanges a smart account can use. Stellar's own order book takes only classic accounts, so
 * its price must not be shown to someone who can't have it.
 */
export const accountQuoteSources = (): QuoteSource[] => [
  createSoroswapQuoter(),
  createAquariusQuoter(),
]

const DEFAULT_SLIPPAGE_BPS = 50
const QUOTE_TIMEOUT_MS = 15_000

function assetOf(side: unknown): ClassicAsset {
  const code = (side as { code?: unknown } | undefined)?.code
  const asset = heldAssets().find((held) => held.code === code)
  if (asset === undefined) {
    throw new PaymentRefused(`Intent accounts can't swap ${String(code)} yet.`)
  }
  return asset
}

function unitsOf(value: unknown): bigint {
  if (typeof value !== 'string' || !/^\d{1,30}$/.test(value)) {
    throw new PaymentRefused('The swap could not be read.')
  }
  const units = BigInt(value)
  if (units <= BigInt(0)) throw new PaymentRefused('The amount must be more than zero.')
  return units
}

async function priceNow(
  sources: QuoteSource[],
  from: ClassicAsset,
  to: ClassicAsset,
  sendAmount: string
): Promise<SwapQuote | undefined> {
  const signal = AbortSignal.timeout(QUOTE_TIMEOUT_MS)
  const outcomes = await Promise.all(
    activeSources(sources).map((source) =>
      source.quote({ kind: 'strict_send', from, to, sendAmount }, signal)
    )
  )
  return bestQuote(outcomes.flatMap((outcome) => (outcome.ok ? [outcome.quote] : [])))
}

/**
 * Builds a swap for the owner to approve. The app's quote says what was agreed to, not where to
 * trade: the price is asked for again, and has to reach the least the person was shown.
 */
export async function buildSwap(
  services: Services,
  account: SmartAccount,
  body: Record<string, unknown>,
  sources: QuoteSource[] = accountQuoteSources()
): Promise<{ envelope: string; payload: string }> {
  const agreed = (body['quote'] ?? {}) as Record<string, unknown>
  const from = assetOf(agreed['from'])
  const to = assetOf(agreed['to'])
  if (from.code === to.code) throw new PaymentRefused('Both sides of the swap are the same coin.')
  const units = unitsOf(agreed['sendAmount'])
  const slippage = checkSlippageBps(body['slippageBps'])
  if (!slippage.ok) throw new PaymentRefused(slippage.error)
  const minReceive = applySlippage(
    unitsOf(agreed['destAmount']).toString(),
    slippage.bps ?? DEFAULT_SLIPPAGE_BPS
  )

  return buildPayment(services, account, { asset: from, units }, async (contract, payer) => {
    const sendAmount = units.toString()
    const best = await priceNow(sources, from, to, sendAmount)
    if (best === undefined) {
      throw new PaymentRefused('No exchange can do this swap right now. Try a smaller amount.')
    }
    if (BigInt(best.destAmount) < BigInt(minReceive)) {
      throw new PaymentRefused('The price has moved, so nothing was swapped. Check the new price.')
    }
    const swap = { account: account.address, from, to, sendAmount, minReceive }
    const call =
      best.source === 'aquarius'
        ? aquariusCall({ ...swap, poolIndex: best.poolIndex ?? '' })
        : soroswapCall(swap)
    return services.accounts.buildCall(
      account.address,
      {
        contract: call.contract,
        fn: call.fn,
        args: call.args.map((arg) => arg.toXdr('base64')),
        spends: { asset: contract, units },
      },
      payer
    )
  })
}
