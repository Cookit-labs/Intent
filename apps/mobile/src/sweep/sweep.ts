import type { Call } from '../account/api'
import { Problem } from '../account/errors'
import { fromUnits, toUnits } from '../money/amount'
import type { ChainId } from '../money/chains'

/*
 * Turning what is left over on every blockchain into XLM. The two routes are not built yet:
 *
 *   GET /sweep/coins?under=5  -> { coins: SmallCoin[] }
 *   GET /sweep/:id            -> { moves: Move[] }
 *
 * It is approved like a payment, with `action: 'sweep'`. A real one needs a signature on each
 * blockchain, and a way to deliver XLM to a smart account, which the swap service refuses today.
 */

/** A coin worth less than this is a small one, in dollars. */
export const SMALL_USD = 5

export interface SmallCoin {
  id: string
  chain: ChainId
  code: string
  amount: string
  usd: string
  /** What it turns into, with every cost taken off. */
  xlm: string
  /** Why it stays where it is, when it can't be moved. */
  why?: string
}

export interface Move {
  id: string
  state: 'moving' | 'done' | 'returned'
  /** What arrived, once it has. */
  xlm?: string
}

export const movable = (coins: readonly SmallCoin[]) => coins.filter(({ why }) => why === undefined)

const sum = (amounts: string[]) =>
  fromUnits(amounts.reduce((all, amount) => all + toUnits(amount), 0n))

/** What the chosen coins are worth, and the XLM they turn into. */
export function total(coins: readonly SmallCoin[], chosen: ReadonlySet<string>) {
  const picked = movable(coins).filter(({ id }) => chosen.has(id))
  return { usd: sum(picked.map(({ usd }) => usd)), xlm: sum(picked.map(({ xlm }) => xlm)) }
}

export const gained = (moves: readonly Move[]) =>
  sum(moves.filter(({ state }) => state === 'done').map(({ xlm }) => xlm ?? '0'))

export const settled = (moves: readonly Move[]) =>
  moves.length > 0 && moves.every(({ state }) => state !== 'moving')

export interface SweepApi {
  /** Empty when there are none, or when the backend can't do this yet. */
  coins(): Promise<SmallCoin[]>
  moves(sweepId: string): Promise<Move[]>
}

export function createSweepApi(call: Call): SweepApi {
  async function list<T>(response: Response, key: string): Promise<T[]> {
    const body = (await response.json().catch(() => undefined)) as
      | Record<string, unknown>
      | undefined
    const found = body?.[key]
    if (!response.ok || !Array.isArray(found)) throw new Problem('backend-down')
    return found as T[]
  }
  const get = { method: 'GET' } as const
  return {
    async coins() {
      const response = await call(`/sweep/coins?under=${SMALL_USD}`, get)
      return response.status === 404 ? [] : list(response, 'coins')
    },
    moves: async (sweepId) =>
      list(await call(`/sweep/${encodeURIComponent(sweepId)}`, get), 'moves'),
  }
}
