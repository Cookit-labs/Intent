/*
 * What coins and stocks sell for in dollars, from CoinGecko's public prices. One request covers them
 * all, and nothing about the person is in it.
 */

const API = 'https://api.coingecko.com/api/v3/coins'
const TIMEOUT_MS = 12_000
const HOUR_MS = 3_600_000

/** What the market shows, in order. */
export const LISTED = [
  { code: 'XLM', name: 'Stellar', id: 'stellar' },
  { code: 'BTC', name: 'Bitcoin', id: 'bitcoin' },
  { code: 'ETH', name: 'Ethereum', id: 'ethereum' },
  { code: 'SOL', name: 'Solana', id: 'solana' },
  { code: 'AVAX', name: 'Avalanche', id: 'avalanche-2' },
  { code: 'NEAR', name: 'NEAR', id: 'near' },
  { code: 'SUI', name: 'Sui', id: 'sui' },
  { code: 'MON', name: 'Monad', id: 'monad' },
] as const

/** Tokens that follow a share price (xStocks), so they trade when the exchange is closed too. */
export const STOCKS = [
  { code: 'AAPLx', name: 'Apple', id: 'apple-xstock' },
  { code: 'NVDAx', name: 'NVIDIA', id: 'nvidia-xstock' },
  { code: 'TSLAx', name: 'Tesla', id: 'tesla-xstock' },
  { code: 'AMZNx', name: 'Amazon', id: 'amazon-xstock' },
  { code: 'GOOGLx', name: 'Alphabet', id: 'alphabet-xstock' },
  { code: 'METAx', name: 'Meta', id: 'meta-xstock' },
  { code: 'MSFTx', name: 'Microsoft', id: 'microsoft-xstock' },
  { code: 'SPYx', name: 'S&P 500', id: 'sp500-xstock' },
] as const

const ALL = [...LISTED, ...STOCKS]
export type Stock = (typeof STOCKS)[number]
export type Listed = (typeof ALL)[number]
export type Code = Listed['code']

export const RANGES = ['1D', '1W', '1M'] as const
export type Range = (typeof RANGES)[number]

export interface Point {
  at: number
  price: number
}

export interface Price {
  now: number
  /** Percent, over the last 24 hours. */
  change: number
  /** Every hour of the last week, oldest first, ending with the price now. */
  week: Point[]
}

export type Market = Partial<Record<Code, Price>>

const isPrice = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

/** A coin whose answer can't be read is simply missing. */
export function readMarket(body: unknown, at: number): Market {
  const market: Market = {}
  if (!Array.isArray(body)) return market
  for (const row of body as Record<string, unknown>[]) {
    const coin = ALL.find(({ id }) => id === row['id'])
    const now = row['current_price']
    const change = row['price_change_percentage_24h']
    if (coin === undefined || !isPrice(now) || typeof change !== 'number') continue
    const line = (row['sparkline_in_7d'] as { price?: unknown } | null | undefined)?.price
    const hours = Array.isArray(line) ? line.filter(isPrice) : []
    market[coin.code] = {
      now,
      change,
      week: [
        ...hours.map((price, i) => ({ at: at - (hours.length - i) * HOUR_MS, price })),
        { at, price: now },
      ],
    }
  }
  return market
}

/** Oldest first, thinned to about four a day. */
export function readMonth(body: unknown): Point[] {
  const prices = (body as { prices?: unknown } | null)?.prices
  if (!Array.isArray(prices)) return []
  const points = (prices as unknown[][]).flatMap(([at, price]) =>
    typeof at === 'number' && isPrice(price) ? [{ at, price }] : []
  )
  return points.filter((_, i) => (points.length - 1 - i) % 6 === 0)
}

async function get(path: string, send: typeof fetch): Promise<unknown> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  try {
    const response = await send(`${API}${path}`, { signal: abort.signal })
    return response.ok ? ((await response.json()) as unknown) : undefined
  } finally {
    clearTimeout(timer)
  }
}

export async function loadMarket(send: typeof fetch = fetch, now = Date.now()): Promise<Market> {
  const ids = ALL.map(({ id }) => id).join(',')
  return readMarket(await get(`/markets?vs_currency=usd&sparkline=true&ids=${ids}`, send), now)
}

export async function loadMonth(code: Code, send: typeof fetch = fetch): Promise<Point[]> {
  const id = ALL.find((coin) => coin.code === code)?.id ?? ''
  return readMonth(await get(`/${id}/market_chart?vs_currency=usd&days=30`, send))
}

/** Enough digits to see a small coin move, and no more. */
export function priced(price: number): string {
  const digits = price >= 1 ? 2 : price >= 0.01 ? 4 : 6
  const [whole = '0', fraction = ''] = price.toFixed(digits).split('.')
  return `$${whole.replace(/\B(?=(\d{3})+$)/g, ',')}.${fraction}`
}

export const moved = (percent: number): string =>
  `${percent < 0 ? '−' : '+'}${Math.abs(percent).toFixed(2)}%`
