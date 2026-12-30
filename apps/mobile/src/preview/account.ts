import { isEmail, RECOVERY_WAIT_MS, type KeyChange } from '../account/recovery'
import type { Assertion, PhoneRecovery, RecoveryKey, Registration } from '../account/types'
import { fromUnits, toUnits } from '../money/amount'
import type { Order, OrderRequest, Quote, Race, Spend, Transfer } from '../money/api'
import { BANKS } from '../money/banks'
import { CHAINS, type ChainId } from '../money/chains'
import { feeOn } from '../money/fee'
import type { Person } from '../people/people'
import type { Move, SmallCoin } from '../sweep/sweep'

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

/** What the sample starts with: $1,284.50 at the prices above. */
const FUNDS = { USDC: toUnits('1054.5'), XLM: toUnits('2000') }
const HELD = ['USDC', 'XLM'] as const
const isHeld = (code: string): code is keyof typeof FUNDS => code in FUNDS

/** Exact, unlike a float. Prices here have at most four decimals. */
const usdOf = (code: keyof typeof FUNDS, units: bigint) =>
  (units * BigInt(Math.round((PRICES[code] ?? 0) * 10_000))) / 10_000n

/** Saved already, so paying somebody by name can be tried. None of them exists. */
export const SAMPLE_PEOPLE: Person[] = [
  { id: 'dio', name: 'Dio', wallets: ['dio.xlm'], banks: [] },
  {
    id: 'mom',
    name: 'Nigerian mom ❤️',
    wallets: [],
    banks: [
      { code: '058', bank: 'Guaranty Trust Bank', number: '0123456789', holder: 'Ngozi Okafor' },
      { code: '100004', bank: 'OPay', number: '8012345678', holder: 'Ngozi Okafor' },
    ],
  },
  { id: 'france', name: 'Mommy in France', wallets: ['mommy.france.xlm'], banks: [] },
  {
    id: 'tunde',
    name: 'Tunde',
    wallets: ['tunde.xlm'],
    banks: [
      {
        code: '090267',
        bank: 'Kuda Microfinance Bank',
        number: '2011223344',
        holder: 'Tunde Bello',
      },
    ],
  },
]
const holderOf = (number: string) =>
  SAMPLE_PEOPLE.flatMap(({ banks }) => banks).find((bank) => bank.number === number)?.holder ??
  'Ada Okafor'

/** What swapping a little into XLM cost on the day this was written: a cent, and 0.6%. */
const leftover = (usd: number) => ((usd * 0.994 - 0.0105) / (PRICES.XLM ?? 1)).toFixed(7)

const small = (chain: ChainId, code: string, usd: number, why?: string): SmallCoin => ({
  id: `${chain}-${code}`,
  chain,
  code,
  amount: fromUnits(toUnits((usd / (PRICES[code] ?? 1)).toFixed(7))),
  usd: String(usd),
  xlm: why === undefined ? fromUnits(toUnits(leftover(usd))) : '0',
  ...(why === undefined ? {} : { why }),
})

const SMALL_COINS = [
  small('near', 'NEAR', 0.61),
  small('sui', 'USDC', 0.52),
  small('sui', 'SUI', 0.43),
  small('avalanche', 'USDT', 0.35),
  small('solana', 'USDC', 0.1),
  small('monad', 'MON', 0.02, 'Moving it costs more than it is worth'),
]
/** How long each coin takes to arrive, one after the other. */
const COIN_MS = 1800

const RATE = 1496
/** Long enough to see the naira on its way before it lands. */
const PAYOUT_MS = 6000

/** What the person has done since the app opened, newest first. */
interface Book {
  held: Record<keyof typeof FUNDS, bigint>
  sent: Transfer[]
  orders: (Order & { paidAt?: number })[]
  races: Race[]
  /** The account's recovery emails, and the last address a code was asked for. */
  emails: RecoveryKey[]
  asked: string
  recovery: PhoneRecovery | null
  sweep: { id: string; at: number; coins: string[] } | null
  /** What earlier sweeps took. */
  swept: string[]
}

const emptyBook = (): Book => ({
  held: { ...FUNDS },
  sent: [],
  orders: [],
  races: [],
  emails: [],
  asked: '',
  recovery: null,
  sweep: null,
  swept: [],
})

/** What the sample's second device shows up as. */
const DEVICE: RecoveryKey = { kind: 'device', label: 'Another device', id: 'sample-recovery' }

const hide = (email: string) => email.trim().replace(/^(.)[^@]*/, '$1***')

const isKeyChange = (change: { action?: unknown }): change is KeyChange =>
  /^add_signer$|_recovery$/.test(String(change.action))

/** No email goes out here, so any six digits are right. */
const isWrong = (change: KeyChange) => 'email' in change && !/^\d{6}$/.test(change.email.code)

const now = ({ paidAt, ...order }: Book['orders'][number]): Order => ({
  ...order,
  status:
    paidAt === undefined ? 'waiting' : Date.now() - paidAt < PAYOUT_MS ? 'processing' : 'paid',
})

function answer(
  path: string,
  body: string,
  sample: Sample,
  book: Book
): [status: number, body: object] {
  const ago = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString()
  const [route = ''] = path.split('?')
  const asked = route.startsWith('/naira/orders/') ? route.slice('/naira/orders/'.length) : ''
  const order = book.orders.find(({ id }) => id === asked)
  if (order !== undefined) return [200, { order: now(order) }]
  if (route.startsWith('/sweep/') && book.sweep?.id === route.slice('/sweep/'.length)) {
    const { at, coins } = book.sweep
    const moves = coins.map((id, i): Move => {
      if (Date.now() - at < COIN_MS * (i + 1)) return { id, state: 'moving' }
      const xlm = SMALL_COINS.find((coin) => coin.id === id)?.xlm ?? '0'
      return { id, state: 'done', xlm }
    })
    return [200, { moves }]
  }
  switch (route) {
    case '/sweep/coins': {
      const gone = [...book.swept, ...(book.sweep?.coins ?? [])]
      return [
        200,
        { coins: sample === 'new' ? [] : SMALL_COINS.filter(({ id }) => !gone.includes(id)) },
      ]
    }
    case '/auth/passkey/challenge':
      return [200, { challenge: 'sample' }]
    case '/auth/passkey/verify':
    case '/auth/passkey/refresh':
      return [200, { accessToken: 'sample', refreshToken: 'sample' }]
    case '/auth/passkey/revoke':
    case '/accounts/delete':
    case '/accounts':
      return [200, {}]
    case '/recovery/email/code': {
      const { email } = JSON.parse(body) as { email?: string }
      if (email !== undefined && !isEmail(email)) return [400, {}]
      if (email !== undefined) book.asked = email
      return [200, { codeId: 'sample' }]
    }
    case '/accounts/me': {
      const recoveryKeys = [...book.emails, ...(sample === 'protected' ? [DEVICE] : [])]
      return [
        200,
        {
          accounts: CHAINS.map(({ id }) => ({ chain: id, address: ADDRESS })),
          ...(sample === 'new'
            ? { balanceUsd: '0.00', coins: [] }
            : {
                balanceUsd: fromUnits(
                  HELD.reduce((sum, code) => sum + usdOf(code, book.held[code]), 0n)
                ),
                coins: HELD.map((code) => ({
                  code,
                  amount: fromUnits(book.held[code]),
                  usd: fromUnits(usdOf(code, book.held[code])),
                })),
              }),
          recoveryDevices: recoveryKeys.length,
          recoveryKeys,
          recovery: book.recovery,
        },
      ]
    }
    case '/accounts/activity': {
      const deposit: Transfer = {
        id: 'sample-deposit',
        direction: 'in',
        code: 'XLM',
        amount: '2000',
        other: ADDRESS,
        hash: 'c'.repeat(64),
        at: ago(4),
      }
      return [200, { transfers: sample === 'new' ? [] : [...book.sent, deposit] }]
    }
    case '/accounts/build': {
      const change = JSON.parse(body) as { action?: unknown }
      if (isKeyChange(change)) {
        // 409: the account already has this recovery device.
        if (change.action === 'add_signer' && 'credential' in change) return [409, {}]
        return isWrong(change) ? [403, {}] : [200, { envelope: body, payload: 'sample' }]
      }
      // Payments are played out, so they can be seen. The empty account shows one being refused.
      if (sample !== 'new') return [200, { envelope: body, payload: 'sample' }]
      break
    }
    case '/accounts/submit': {
      const { envelope } = JSON.parse(body) as { envelope: string }
      if (sample !== 'new' || /"action":"(add_signer|\w+_recovery)"/.test(envelope))
        return [200, {}]
      break
    }
    case '/send/resolve':
      return [200, { address: (JSON.parse(body) as { recipient: string }).recipient }]
    case '/naira/banks':
      return [200, { banks: BANKS }]
    case '/naira/rate':
      return [200, { ngnPerUsd: RATE }]
    case '/naira/verify':
      return [
        200,
        { accountName: holderOf((JSON.parse(body) as { accountNumber: string }).accountNumber) },
      ]
    case '/naira/orders':
      if (body !== '') {
        if (sample === 'new') break
        const { amountUsdc, bankCode, accountNumber } = JSON.parse(body) as OrderRequest
        const made: Order = {
          id: `sample-${book.orders.length + 1}`,
          status: 'waiting',
          coin: 'usdc',
          amount: String(amountUsdc),
          amountNgn: (amountUsdc * RATE).toFixed(2),
          rate: String(RATE),
          bankName: BANKS.find(({ code }) => code === bankCode)?.name ?? 'Bank',
          accountName: holderOf(accountNumber),
          accountMask: `••••${accountNumber.slice(-4)}`,
          depositAddress: ADDRESS,
          createdAt: ago(0),
        }
        book.orders.unshift(made)
        return [200, { order: made }]
      }
      return [
        200,
        {
          orders:
            sample === 'new'
              ? []
              : [
                  ...book.orders.filter(({ paidAt }) => paidAt !== undefined).map(now),
                  {
                    id: 'sample-order',
                    status: 'paid',
                    coin: 'usdc',
                    amount: '25',
                    amountNgn: '37400',
                    rate: String(RATE),
                    bankName: 'Guaranty Trust Bank',
                    accountName: 'Ada Okafor',
                    accountMask: '••••6789',
                    paymentHash: 'a'.repeat(64),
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
                  ...book.races,
                  {
                    raceId: 'sample-race',
                    startedAt: ago(1),
                    tokenIn: 'XLM',
                    tokenOut: 'USDC',
                    sizeUsd: 12.5,
                    winner: 'sample',
                    executedHash: 'b'.repeat(64),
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

/** Shaped like a transaction on Stellar, but not one. */
const sampleHash = () =>
  Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')

/** Writes a payment down under its hash. `submitted` holds what `/accounts/build` handed out. */
function settle(submitted: string, book: Book, hash: string) {
  const { envelope } = JSON.parse(submitted) as { envelope: string }
  const spend = JSON.parse(envelope) as Spend | KeyChange
  if (isKeyChange(spend)) {
    if (spend.action === 'add_signer') {
      book.emails.push({ kind: 'email', label: hide(book.asked) })
    } else {
      book.recovery =
        spend.action === 'start_recovery'
          ? { readyAt: Date.now() + RECOVERY_WAIT_MS, here: true }
          : null
    }
    return
  }
  if (spend.action === 'transfer') {
    if (isHeld(spend.asset)) book.held[spend.asset] -= toUnits(feeOn(spend.amount).total)
    book.sent.unshift({
      id: hash,
      direction: 'out',
      code: spend.asset,
      amount: spend.amount,
      other: spend.to,
      hash,
      at: new Date().toISOString(),
    })
    return
  }
  if (spend.action === 'sweep') {
    book.swept.push(...(book.sweep?.coins ?? []))
    book.sweep = { id: hash, at: Date.now(), coins: spend.coins.map(({ id }) => id) }
    return
  }
  if (spend.action === 'offramp') {
    const order = book.orders.find(({ id }) => id === spend.orderId)
    if (order === undefined) return
    order.paidAt = Date.now()
    order.paymentHash = hash
    book.held.USDC -= toUnits(order.amount)
    return
  }
  const { from, to, sendAmount, destAmount } = spend.quote
  if (isHeld(from.code)) book.held[from.code] -= BigInt(sendAmount)
  if (isHeld(to.code)) book.held[to.code] += BigInt(destAmount)
  book.races.unshift({
    raceId: `sample-race-${book.races.length + 1}`,
    startedAt: new Date().toISOString(),
    tokenIn: from.code,
    tokenOut: to.code,
    sizeUsd: Number(fromUnits(BigInt(sendAmount))) * (PRICES[from.code] ?? 1),
    winner: null,
    executedHash: hash,
    executedOk: true,
  })
}

/**
 * Stands in for `fetch`. Every path it doesn't know is refused, never passed on. A payment takes
 * `sendingMs`, as a real one would.
 */
export function sampleFetch(baseUrl: string, sample: () => Sample, sendingMs = 0): typeof fetch {
  const book = emptyBook()
  return async (url, init) => {
    const path = String(url).slice(baseUrl.length)
    const body = typeof init?.body === 'string' ? init.body : ''
    const [status, json] = answer(path, body, sample(), book)
    if (path === '/accounts/delete') Object.assign(book, emptyBook())
    if (path === '/accounts/submit' && status === 200) {
      const hash = sampleHash()
      settle(body, book, hash)
      Object.assign(json, book.sweep?.id === hash ? { sweepId: hash } : { hash })
      await new Promise((resolve) => setTimeout(resolve, sendingMs))
    }
    return new Response(JSON.stringify(json), { status })
  }
}
