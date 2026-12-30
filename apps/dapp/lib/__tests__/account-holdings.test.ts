import type { ChainAccountAdapter } from '@intent/accounts'
import { describe, expect, it } from 'vitest'

import { holdings } from '../accounts/holdings'
import { sacFor } from '../swap/build-soroban'
import { USDC, XLM } from '../swap/assets'

const holding = (xlm: string, usdc: string) =>
  ({
    balance: (_address: string, asset: string) =>
      Promise.resolve(
        BigInt(({ [sacFor(XLM)]: xlm, [sacFor(USDC)]: usdc } as Record<string, string>)[asset] ?? 0)
      ),
  }) as unknown as ChainAccountAdapter
const PRICES = { XLM: { usd: 0.11, source: 'reflector' }, USDC: { usd: 1, source: 'reflector' } }

describe('what an account holds', () => {
  it('is told coin by coin, with the total in dollars', async () => {
    expect(await holdings(holding('10000000000', '25000000'), 'C1', PRICES)).toEqual({
      coins: [
        { code: 'USDC', amount: '2.5', usd: '2.50' },
        { code: 'XLM', amount: '1000', usd: '110.00' },
      ],
      balanceUsd: '112.50',
    })
  })

  it('is nothing, not unknown, for a new account', async () => {
    expect(await holdings(holding('0', '0'), 'C1', {})).toEqual({ coins: [], balanceUsd: '0.00' })
  })

  it('still lists a coin whose price is not known', async () => {
    expect(await holdings(holding('10000000', '0'), 'C1', {})).toEqual({
      coins: [{ code: 'XLM', amount: '1' }],
    })
  })
})
