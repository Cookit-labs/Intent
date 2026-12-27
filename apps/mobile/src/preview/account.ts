import type { Assertion, Registration } from '../account/types'
import { fromUnits, toUnits } from '../money/amount'
import type { Quote, Spend } from '../money/api'
import { CHAINS } from '../money/chains'
import { feeOn } from '../money/fee'

/*
 * A made-up account for working on the signed-in screens in Expo Go, which can't make a passkey.
 * It answers every request on the phone, so nothing reaches the backend and no money can move.
 */

export const SAMPLES = ['new', 'funded', 'protected'] as const
export type Sample = (typeof SAMPLES)[number]

/** Not shaped like a real address, so nobody can send money to it. */
const ADDRESS = 'SAMPLE ACCOUNT, NO REAL ADDRESS'
const DAY_MS = 24 * 60 * 60 * 1000

export const sampleRegistration = (id: string): Registration => ({
  id,
  rawId: id,
  response: { clientDataJSON: '', attestationObject: '' },
})

export const sampleAssertion = (id: string): Assertion => ({
  id,
  response: { authenticatorData: '', clientDataJSON: '', signature: '' },
})

/** Made-up dollar prices, near the real ones, so amounts look right. */
const PRICES: Record<string, number> = {
  USDC: 1,
  USDT: 1,
  XLM: 0.115,
  SOL: 60,
  SUI: 0.57,
  NEAR: 2.2,
  AVAX: 5.7,
  MON: 0.0088,
}

export function sampleQuote(from: string, to: string, amount: string): Quote {
  const dollars = Number(amount) * (PRICES[from] ?? 1) * 0.999
  return {
    source: 'Sample only',
    from: { code: from },
    to: { code: to },
    sendAmount: toUnits(amount).toString(),
    destAmount: toUnits((dollars / (PRICES[to] ?? 1)).toFixed(7)).toString(),
  }
}

/** The real reading is done by a model. This knows a balance question and repeats anything else. */
function read(body: string): object {
  const { turns } = JSON.parse(body) as { turns: { content: string }[] }
  const said = turns[turns.length - 1]?.content ?? ''
  if (/\bbalance\b/i.test(said)) return { outcome: 'balance' }
  return {
    outcome: 'help',
    reply: `I got "${said}". This is a sample account, so the agents can't answer it here.`,
  }
}

const FUNDS = toUnits('1284.5')

function answer(
  path: string,
  body: string,
  sample: Sample,
  spent: bigint
): [status: number, body: object] {
  const ago = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString()
  switch (path.split('?')[0]) {
    case '/auth/passkey/challenge':
      return [200, { challenge: 'sample' }]
    case '/auth/passkey/verify':
    case '/auth/passkey/refresh':
      return [200, { accessToken: 'sample', refreshToken: 'sample' }]
    case '/auth/passkey/revoke':
    case '/accounts':
      return [200, {}]
    case '/accounts/me':
      return [
        200,
        {
          accounts: CHAINS.map(({ id }) => ({ chain: id, address: ADDRESS })),
          balanceUsd: sample === 'new' ? '0.00' : fromUnits(FUNDS - spent),
          recoveryDevices: sample === 'protected' ? 1 : 0,
        },
      ]
    case '/accounts/build':
      // 409: the account already has this recovery device.
      if (body.includes('"add_signer"')) return [409, {}]
      // Sending is played out, so it can be seen. The empty account shows it being refused.
      if (sample !== 'new' && (JSON.parse(body) as Spend).action === 'transfer') {
        return [200, { envelope: body, payload: 'sample' }]
      }
      break
    case '/accounts/submit':
      if (sample !== 'new') return [200, { hash: 'sample' }]
      break
    case '/send/resolve':
      return [200, { address: (JSON.parse(body) as { recipient: string }).recipient }]
    case '/naira/orders':
      if (body !== '') break
      return [
        200,
        {
          orders:
            sample === 'new'
              ? []
              : [
                  {
                    id: 'sample-order',
                    status: 'paid',
                    coin: 'usdc',
                    amount: '25',
                    amountNgn: '37400',
                    bankName: 'Sample Bank',
                    createdAt: ago(3),
                  },
                ],
        },
      ]
    case '/agents/history':
      return [
        200,
        {
          entries:
            sample === 'new'
              ? []
              : [
                  {
                    raceId: 'sample-race',
                    startedAt: ago(1),
                    tokenIn: 'XLM',
                    tokenOut: 'USDC',
                    sizeUsd: 12.5,
                    winner: 'sample',
                    executedHash: 'sample',
                    executedOk: true,
                  },
                ],
        },
      ]
    // The two the real route prices today.
    case '/prices/market':
      return [
        200,
        {
          prices: Object.fromEntries(
            ['XLM', 'USDC'].map((symbol) => [
              symbol,
              { symbol, usd: PRICES[symbol], source: 'fallback', asOf: ago(0) },
            ])
          ),
        },
      ]
    case '/swap/quote': {
      const { from, to, amount } = JSON.parse(body) as Record<'from' | 'to' | 'amount', string>
      return [200, { best: sampleQuote(from, to, amount) }]
    }
    case '/intent/orchestrate':
      return [200, read(body)]
  }
  return [400, { message: "This is a sample account, so that isn't available here." }]
}

/** The USDC a payment takes, fee included. `submitted` holds what `/accounts/build` handed out. */
function usdcIn(submitted: string): bigint {
  const { envelope } = JSON.parse(submitted) as { envelope: string }
  const spend = JSON.parse(envelope) as Spend
  return spend.action === 'transfer' && spend.asset === 'USDC'
    ? toUnits(feeOn(spend.amount).total)
    : 0n
}

/**
 * Stands in for `fetch`. Every path it doesn't know is refused, never passed on. A payment takes
 * `sendingMs`, as a real one would.
 */
export function sampleFetch(baseUrl: string, sample: () => Sample, sendingMs = 0): typeof fetch {
  let spent = 0n
  return async (url, init) => {
    const path = String(url).slice(baseUrl.length)
    const body = typeof init?.body === 'string' ? init.body : ''
    const [status, json] = answer(path, body, sample(), spent)
    if (path === '/accounts/submit' && status === 200) {
      spent += usdcIn(body)
      await new Promise((resolve) => setTimeout(resolve, sendingMs))
    }
    return new Response(JSON.stringify(json), { status })
  }
}
