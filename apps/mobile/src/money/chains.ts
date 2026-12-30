/**
 * The blockchains Intent supports, in the order they are shown. Ids are the backend's, and each one's
 * own coin comes last.
 */
export const CHAINS = [
  { id: 'stellar', name: 'Stellar', coins: ['USDC', 'XLM'] },
  { id: 'solana', name: 'Solana', coins: ['USDC', 'USDT', 'SOL'] },
  { id: 'sui', name: 'Sui', coins: ['USDC', 'SUI'] },
  { id: 'near', name: 'NEAR', coins: ['USDC', 'USDT', 'NEAR'] },
  { id: 'avalanche', name: 'Avalanche', coins: ['USDC', 'USDT', 'AVAX'] },
  { id: 'monad', name: 'Monad', coins: ['USDC', 'MON'] },
] as const

export type ChainId = (typeof CHAINS)[number]['id']

/** A coin on one blockchain. The same coin on another is a different thing to send. */
export interface Coin {
  chain: ChainId
  code: string
}

export interface Pair {
  from: Coin
  to: Coin
}

export const chainName = (id: ChainId): string =>
  CHAINS.find((chain) => chain.id === id)?.name ?? id

export const coinsOn = (id: ChainId): readonly string[] =>
  CHAINS.find((chain) => chain.id === id)?.coins ?? []

const NAMES: Record<string, string> = {
  USDC: 'USD Coin',
  USDT: 'Tether',
  XLM: 'Stellar Lumens',
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  SUI: 'Sui',
  NEAR: 'NEAR Protocol',
  AVAX: 'Avalanche',
  MON: 'Monad',
}

/** A coin's full name, when we know it. */
export const coinName = (code: string): string | undefined => NAMES[code]

/** The coins whose code or name has what was typed, those starting with it first. */
export function findCoins(codes: readonly string[], typed: string): readonly string[] {
  const text = typed.trim().toLowerCase()
  if (text === '') return codes
  const words = (code: string) => [code, coinName(code) ?? ''].map((word) => word.toLowerCase())
  const starts = (code: string) => words(code).some((word) => word.startsWith(text))
  const found = codes.filter((code) => words(code).some((word) => word.includes(text)))
  return [...found.filter(starts), ...found.filter((code) => !starts(code))]
}

const same = (a: Coin, b: Coin) => a.chain === b.chain && a.code === b.code

/** Changes one side. Choosing what the other side already has turns the pair around. */
export function choose(pair: Pair, side: keyof Pair, coin: Coin): Pair {
  const other = side === 'from' ? 'to' : 'from'
  if (same(pair[other], coin)) return { from: pair.to, to: pair.from }
  return { ...pair, [side]: coin }
}
