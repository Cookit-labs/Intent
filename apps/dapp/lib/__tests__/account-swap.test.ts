import type { ChainAccountAdapter, ContractCall } from '@intent/accounts'
import { randomUUID } from 'node:crypto'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { usePgliteAsPool } from './fakes/pglite-pool'
import { buildSwap } from '../accounts/swap'
import { getAccountStore, type AccountStore, type SmartAccount } from '../accounts/store'
import { aquariusRouter, soroswapRouter } from '../swap/contract-registry'
import { sacFor } from '../swap/build-soroban'
import { USDC, XLM } from '../swap/assets'
import type { QuoteSource, SwapQuote } from '../swap/quote'

/** Which swap an account is asked to approve, without a network. */

const LOTS = BigInt(1_000_000_000_000)
const buildCall = vi.fn((_address: string, _call: ContractCall) =>
  Promise.resolve({ payload: 'to-sign', state: '{}' })
)
const accounts = {
  chain: 'stellar',
  balance: () => Promise.resolve(BigInt(1_000_000_000)),
  isDeployed: () => Promise.resolve(true),
  limit: () => Promise.resolve({ dailyUnits: LOTS, perPaymentUnits: LOTS, spentUnits: BigInt(0) }),
  buildCall,
} as unknown as ChainAccountAdapter

const quoteOf = (source: 'soroswap' | 'aquarius', destAmount: string): SwapQuote => ({
  source,
  kind: 'strict_send',
  from: XLM,
  to: USDC,
  sendAmount: '100000000',
  destAmount,
  path: [],
  quotedAt: '2026-12-29T12:00:00Z',
  ...(source === 'aquarius' ? { poolIndex: 'ab'.repeat(32) } : {}),
})
const says = (...quotes: SwapQuote[]): QuoteSource[] =>
  quotes.map((quote) => ({
    id: quote.source,
    displayName: quote.source,
    isConfigured: () => true,
    quote: () => Promise.resolve({ ok: true, quote }),
  }))

let store: AccountStore
let account: SmartAccount

beforeAll(async () => {
  process.env['SPONSOR_SECRET_KEY'] = Keypair.random().secret()
  await usePgliteAsPool()
  store = await getAccountStore()
  account = {
    userId: randomUUID(),
    chain: 'stellar',
    network: 'testnet',
    address: StrKey.encodeContract(Buffer.alloc(32, 1)),
    credentialId: 'id',
    publicKey: new Uint8Array(65),
  }
}, 60_000)
beforeEach(() => vi.clearAllMocks())

const APPROVED = {
  from: { code: 'XLM' },
  to: { code: 'USDC' },
  sendAmount: '100000000',
  destAmount: '40000000',
}
const swap = (sources: QuoteSource[], quote: object = {}, body: object = {}) =>
  buildSwap(
    { store, accounts },
    account,
    { action: 'swap', quote: { ...APPROVED, ...quote }, slippageBps: 100, ...body },
    sources
  )

describe('swapping from an account', () => {
  it('takes the best exchange, and never less than was approved', async () => {
    const built = await swap(says(quoteOf('soroswap', '39900000'), quoteOf('aquarius', '40100000')))
    expect(built.payload).toBe('to-sign')
    expect(await store.payment(built.envelope, account.userId)).toBeDefined()
    const call = buildCall.mock.calls[0]?.[1]
    expect(call).toMatchObject({
      contract: aquariusRouter(),
      fn: 'swap',
      spends: { asset: sacFor(XLM), units: BigInt(100_000_000) },
    })
    // 40 less one percent, not 40.1 less one percent: that is the figure on the screen.
    const { scValToNative, xdr } = await import('@stellar/stellar-sdk')
    const read = (arg: string) => scValToNative(xdr.ScVal.fromXdr(arg, 'base64')) as unknown
    expect(call?.args.map(read).slice(-2)).toEqual([BigInt(100_000_000), BigInt(39_600_000)])
    expect(read(call?.args[0] ?? '')).toBe(account.address)
  })

  it('can go through Soroswap, back to the account', async () => {
    await swap(says(quoteOf('soroswap', '40000000')))
    const call = buildCall.mock.calls[0]?.[1]
    expect(call).toMatchObject({ contract: soroswapRouter(), fn: 'swap_exact_tokens_for_tokens' })
    const { scValToNative, xdr } = await import('@stellar/stellar-sdk')
    expect(scValToNative(xdr.ScVal.fromXdr(call?.args[3] ?? '', 'base64'))).toBe(account.address)
  })

  it('stops when the price has moved further than was approved', async () => {
    await expect(swap(says(quoteOf('soroswap', '39599999')))).rejects.toThrow(/price has moved/)
    expect(buildCall).not.toHaveBeenCalled()
  })

  it('stops when no exchange answers', async () => {
    await expect(swap([])).rejects.toThrow(/No exchange/)
  })

  it.each([
    [{ to: { code: 'XLM' } }, {}, /same/],
    [{ to: { code: 'SCAMCOIN' } }, {}, /can't swap/],
    [{ sendAmount: '-5' }, {}, /could not be read/],
    [{ sendAmount: '0' }, {}, /more than zero/],
    [{ destAmount: '0' }, {}, /more than zero/],
    [{ sendAmount: '1000000001' }, {}, /You have 100 XLM/],
    [{}, { slippageBps: 9000 }, /slippage/],
  ])('refuses %j %j', async (quote, body, why) => {
    await expect(swap(says(quoteOf('soroswap', '40000000')), quote, body)).rejects.toThrow(why)
  })
})
