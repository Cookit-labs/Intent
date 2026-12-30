import type { ChainAccountAdapter } from '@intent/accounts'

import { USDC, XLM, fromBaseUnits, type ClassicAsset } from '../swap/assets'
import { sacFor } from '../swap/build-soroban'

/** What an Intent account can hold: the assets it opens with a spending limit for. */
export const heldAssets = (): ClassicAsset[] => [USDC, XLM]

export interface Holdings {
  /** Only what there is some of. `usd` is left out when the coin has no live price. */
  coins: { code: string; amount: string; usd?: string }[]
  /** Left out when something in it has no live price. */
  balanceUsd?: string
}

/** Rounded down, so it never shows money that isn't there. */
const cents = (usd: number) => (Math.floor(usd * 100) / 100).toFixed(2)

export async function holdings(
  accounts: ChainAccountAdapter,
  address: string,
  prices: Record<string, { usd: number; source: string }>
): Promise<Holdings> {
  const held = await Promise.all(
    heldAssets().map(async (asset) => {
      const { code } = asset
      const units = await accounts.balance(address, sacFor(asset))
      const amount = fromBaseUnits(units.toString()).replace(/\.?0+$/, '')
      const price = prices[code]
      const known = price !== undefined && (price.source !== 'fallback' || code === 'USDC')
      return { code, units, amount, usd: known ? Number(amount) * price.usd : undefined }
    })
  )
  const coins = held.filter(({ units }) => units > BigInt(0))
  return {
    coins: coins.map(({ code, amount, usd }) => ({
      code,
      amount,
      ...(usd === undefined ? {} : { usd: cents(usd) }),
    })),
    ...(coins.some(({ usd }) => usd === undefined)
      ? {}
      : { balanceUsd: cents(coins.reduce((sum, { usd = 0 }) => sum + usd, 0)) }),
  }
}
