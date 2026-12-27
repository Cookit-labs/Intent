import { describe, expect, it } from 'vitest'

import { toUnits } from '../../money/amount'
import { FOLLOW_UPS, SAMPLE_ASSETS, SAMPLE_TOTAL } from '../sample'

describe('the balance demo', () => {
  it('shows a total that is the sum of its assets', () => {
    const sum = SAMPLE_ASSETS.reduce((all, { usd }) => all + toUnits(usd), 0n)
    expect(sum).toBe(toUnits(SAMPLE_TOTAL))
  })

  it('answers about USDC with the amount in the breakdown', () => {
    const usdc = SAMPLE_ASSETS.find(({ code }) => code === 'USDC')
    expect(FOLLOW_UPS[0].answer).toContain(`${usdc?.amount} USDC on ${usdc?.network}`)
  })
})
