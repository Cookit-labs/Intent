import type { Call, CallInit } from '../account/api'
import { Problem } from '../account/errors'
import type { Assertion } from '../account/types'

/*
 * Every money, chat and history route the app calls, always as the signed-in person.
 *
 * Quotes, names, banks, off-ramp orders, chat and history are the web app's own routes. Paying is
 * not: `/swap/build`, `/send/build` and `/naira/orders/:id/build` make a transaction for a browser
 * wallet to sign, which a smart account can't do. So every payment goes through the account service
 * (Cookit-labs/Intent#204, not merged yet), whose actions are chosen here:
 *
 *   POST /accounts/build   { action: 'transfer', asset, amount, to }
 *                          { action: 'swap', quote, slippageBps }
 *                          { action: 'offramp', orderId }          -> { envelope, payload }
 *   POST /accounts/submit  { envelope, credential }                -> { hash? }
 *                          or { ok: false, reason }, where `unconfirmed` and `network_error` mean
 *                          the payment may still go through
 */

/** Quotes ask several exchanges, and orders ask the payout provider. */
const SLOW_MS = 45_000

export type Spend =
  | {
      action: 'transfer'
      asset: string
      amount: string
      to: string
    }
  | { action: 'swap'; quote: Quote; slippageBps: number }
  | { action: 'offramp'; orderId: string }

export interface Built {
  envelope: string
  payload: string
}

/** A route the backend can execute. Sent back as it came, so nothing in it is dropped. */
export interface Quote {
  source: string
  from: { code: string }
  to: { code: string }
  /** In units of the seventh decimal, like `destAmount`. */
  sendAmount: string
  destAmount: string
}

export interface Resolved {
  address: string
  memo?: string
  memoType?: string
}

export interface Bank {
  code: string
  name: string
}

export type OrderStatus = 'waiting' | 'processing' | 'paid' | 'expired' | 'failed'

export interface Order {
  id: string
  status: OrderStatus
  coin: string
  amount: string
  amountNgn: string
  rate: string
  bankName: string
  accountName: string
  accountMask: string
  /** Where the payout provider takes the dollars. */
  depositAddress?: string
  /** The payment on Stellar, once it is known. */
  paymentHash?: string
  createdAt?: string
}

export interface OrderRequest {
  account: string
  amountUsdc: number
  bankCode: string
  accountNumber: string
  /** The same on a retry, so a lost answer can't become a second payout. */
  idempotencyKey: string
}

export interface Race {
  raceId: string
  startedAt: string
  tokenIn: string
  tokenOut: string
  sizeUsd: number | null
  winner: string | null
  executedHash: string | null
  /** False when the swap failed, or was never confirmed. */
  executedOk: boolean
}

export interface MoneyApi {
  build(spend: Spend): Promise<Built>
  submit(envelope: string, credential: Assertion, raceId?: string): Promise<{ hash?: string }>
  resolve(recipient: string, asset: string): Promise<Resolved>
  quote(from: string, to: string, amount: string): Promise<Quote>
  /** What can be swapped or sent, XLM first. */
  assets(): Promise<string[]>
  banks(): Promise<Bank[]>
  /** Naira per dollar, for an estimate only. The order locks its own. */
  rate(): Promise<number>
  accountName(bankCode: string, accountNumber: string): Promise<string>
  createOrder(order: OrderRequest): Promise<Order>
  order(id: string): Promise<Order>
  orders(): Promise<Order[]>
  races(account: string): Promise<Race[]>
  read(body: unknown, signal?: AbortSignal): Promise<Record<string, unknown>>
  compete(body: unknown, signal: AbortSignal): Promise<Response>
}

/** The submit answers that don't say whether the payment went through. */
const NO_VERDICT = ['unconfirmed', 'network_error']

/** The backend's sentence for a person, if it gave one. A bare code like `no_route` is not one. */
export function reasonIn(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const { message, error } = body as { message?: unknown; error?: unknown }
  const text = [message, error].find((t) => typeof t === 'string' && t.trim().includes(' '))
  if (typeof text !== 'string') return undefined
  const said = text
    .trim()
    .replace(/cash(?:ing)?[ -]?out/gi, (match) => (/^C/.test(match) ? 'Off-ramp' : 'off-ramp'))
  // A name or address at the start stays as it was typed.
  const sentence = /^[a-z]+ /.test(said) ? said.charAt(0).toUpperCase() + said.slice(1) : said
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`
}

export function createMoneyApi(call: Call): MoneyApi {
  async function json<T>(path: string, keys: (keyof T & string)[], init?: CallInit): Promise<T> {
    const response = await call(path, init)
    const body: unknown = await response.json().catch(() => undefined)
    // A missing route answers with a page, not JSON.
    if (typeof body !== 'object' || body === null) throw new Problem('backend-down')
    if (!response.ok) {
      const message = reasonIn(body)
      throw new Problem('refused', message === undefined ? {} : { message, cause: body })
    }
    if (keys.some((key) => !(key in body))) throw new Problem('backend-down')
    return body as T
  }
  const get = { method: 'GET' } as const

  return {
    build: (spend) =>
      json<Built>('/accounts/build', ['envelope', 'payload'], { body: spend, timeoutMs: SLOW_MS }),

    async submit(envelope, credential, raceId) {
      const body = await json<{ ok?: boolean; hash?: string; reason?: string }>(
        '/accounts/submit',
        [],
        {
          body: { envelope, credential },
          timeoutMs: SLOW_MS,
          // Credits the agent whose plan this is, and links it in history.
          ...(raceId === undefined ? {} : { headers: { 'x-intent-race': raceId } }),
        }
      )
      if (body.ok === false) {
        if (NO_VERDICT.includes(body.reason ?? '')) throw new Problem('unsure')
        const message = reasonIn(body)
        throw new Problem('refused', message === undefined ? {} : { message })
      }
      return body.hash === undefined ? {} : { hash: body.hash }
    },

    resolve: (recipient, asset) =>
      json<Resolved>('/send/resolve', ['address'], { body: { recipient, asset } }),

    async quote(from, to, amount) {
      const { best } = await json<{ best?: Quote }>('/swap/quote', [], {
        body: { from, to, amount, kind: 'strict_send' },
        timeoutMs: SLOW_MS,
      })
      // "No route" is a normal answer, not a failure.
      if (best === undefined) {
        throw new Problem('refused', {
          message: `Nobody is trading ${from} for ${to} at that size right now. Try a smaller amount.`,
        })
      }
      return best
    },

    async assets() {
      const { prices } = await json<{ prices: Record<string, unknown> }>(
        '/prices/market',
        ['prices'],
        get
      )
      return ['XLM', ...Object.keys(prices).filter((code) => code !== 'XLM' && code !== 'USDC')]
    },

    banks: async () => (await json<{ banks: Bank[] }>('/naira/banks', ['banks'], get)).banks,

    rate: async () =>
      (await json<{ ngnPerUsd: number }>('/naira/rate', ['ngnPerUsd'], get)).ngnPerUsd,

    accountName: async (bankCode, accountNumber) =>
      (
        await json<{ accountName: string }>('/naira/verify', ['accountName'], {
          body: { bankCode, accountNumber },
          timeoutMs: SLOW_MS,
        })
      ).accountName,

    createOrder: async (order) =>
      (
        await json<{ order: Order }>('/naira/orders', ['order'], {
          body: { coin: 'usdc', ...order },
          timeoutMs: SLOW_MS,
        })
      ).order,

    order: async (id) =>
      (await json<{ order: Order }>(`/naira/orders/${encodeURIComponent(id)}`, ['order'], get))
        .order,

    orders: async () => (await json<{ orders: Order[] }>('/naira/orders', ['orders'], get)).orders,

    races: async (account) =>
      (
        await json<{ entries: Race[] }>(
          `/agents/history?account=${encodeURIComponent(account)}`,
          ['entries'],
          get
        )
      ).entries,

    read: (body, signal) =>
      json<Record<string, unknown>>('/intent/orchestrate', ['outcome'], {
        body,
        timeoutMs: SLOW_MS,
        ...(signal === undefined ? {} : { signal }),
      }),

    async compete(body, signal) {
      const response = await call('/agents/compete', { body, signal, timeoutMs: SLOW_MS })
      if (!response.ok || response.body === null) throw new Problem('backend-down')
      return response
    },
  }
}
