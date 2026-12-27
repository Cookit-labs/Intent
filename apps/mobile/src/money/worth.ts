import { dollars, fromUnits, toUnits } from './amount'
import { LISTED, type Market } from './market'

const DOLLARS = ['USDC', 'USDT']
const CENT = toUnits('0.01')

/** What an amount is worth in dollars, or `undefined` when its price isn't known. */
export function worth(
  amount: string,
  asset: string,
  market: Market | undefined
): string | undefined {
  const units = toUnits(amount)
  if (units <= 0n) return undefined
  if (DOLLARS.includes(asset)) return shown(units)
  const code = LISTED.find((coin) => coin.code === asset)?.code
  const price = code === undefined ? undefined : market?.[code]?.now
  if (price === undefined) return undefined
  return shown(toUnits((Number(amount) * price).toFixed(7)))
}

const shown = (units: bigint) => (units < CENT ? 'Under $0.01' : dollars(fromUnits(units)))
