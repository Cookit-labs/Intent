import type { HeldCoin } from '../account/types'

import { coins, dollars, toUnits } from './amount'

type Held = readonly HeldCoin[] | undefined

/** How much there is of one coin, or `undefined` while that isn't known. */
export function heldOf(held: Held, code: string): string | undefined {
  if (held === undefined) return undefined
  return held.find((coin) => coin.code === code)?.amount ?? '0'
}

export function haveLine(held: Held, code: string): string | undefined {
  const amount = heldOf(held, code)
  return amount === undefined ? undefined : `You have ${coins(amount, code)}`
}

/** Why an amount can't be paid, when there is less of the coin than that. */
export function tooMuch(held: Held, code: string, amount: string): string | undefined {
  const has = heldOf(held, code)
  if (has === undefined || toUnits(amount) <= toUnits(has)) return undefined
  return `You have ${coins(has, code)}, which is less than that.`
}

/** The coin a payment most likely leaves from: the one worth most. */
export function mainCoin(held: Held): string {
  const [first] = [...(held ?? [])].sort((a, b) => Number(b.usd ?? 0) - Number(a.usd ?? 0))
  return first?.code ?? 'USDC'
}

/** The answer to "what's my balance?". */
export function holdingsLine(balanceUsd: string | undefined, held: Held): string {
  if (held?.length === 0) return "You don't have any coins yet."
  const each = held?.map(({ code, amount }) => coins(amount, code)) ?? []
  const last = each.pop()
  const list = each.length === 0 ? last : `${each.join(', ')} and ${last}`
  const total = balanceUsd === undefined ? undefined : dollars(balanceUsd)
  if (total === undefined && list === undefined) return "I can't read your balance right now."
  return `You have ${[total, list].filter((part) => part !== undefined).join(': ')}.`
}
