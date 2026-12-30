import { describe, expect, it } from 'vitest'

import { worth } from '../worth'

const market = { XLM: { now: 0.115, change: 1, week: [] } }

describe('worth', () => {
  it('counts dollar coins one for one, without a market', () => {
    expect(worth('50', 'USDC', undefined)).toBe('$50.00')
    expect(worth('1234.567', 'USDT', undefined)).toBe('$1,234.56')
  })

  it('uses the price of a listed coin', () => {
    expect(worth('100', 'XLM', market)).toBe('$11.50')
  })

  it('says nothing when the price is not known', () => {
    expect(worth('1', 'XLM', undefined)).toBeUndefined()
    expect(worth('1', 'SOL', market)).toBeUndefined()
    expect(worth('1', 'AQUA', market)).toBeUndefined()
    expect(worth('0', 'USDC', market)).toBeUndefined()
  })

  it('never shows a small amount as nothing', () => {
    expect(worth('0.01', 'XLM', market)).toBe('Under $0.01')
    expect(worth('0.001', 'USDC', undefined)).toBe('Under $0.01')
  })
})
