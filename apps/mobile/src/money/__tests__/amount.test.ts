import { describe, expect, it } from 'vitest'

import { atLeast, coins, dollars, fromUnits, naira, parseAmount, toUnits } from '../amount'

describe('amounts', () => {
  it.each([
    ['25', '25'],
    ['25.50', '25.50'],
    ['0,5', '0.5'],
    ['007', '7'],
    ['5.', '5'],
    ['0.0000001', '0.0000001'],
  ])('reads %s as %s', (typed, amount) => {
    expect(parseAmount(typed)).toBe(amount)
  })

  it.each(['', '0', '0.0', '-5', '1e3', 'abc', '1.2.3', '0.00000001', '1,000', '.5'])(
    'refuses %s',
    (typed) => {
      expect(parseAmount(typed)).toBeUndefined()
    }
  )

  it('counts exactly, where floats would not', () => {
    expect(toUnits('0.1') + toUnits('0.2')).toBe(toUnits('0.3'))
    expect(fromUnits('1234500000')).toBe('123.45')
    expect(atLeast('10000001', 50)).toBe('9950000')
  })

  it('shows money without rounding it up', () => {
    expect(dollars('1234.999')).toBe('$1,234.99')
    expect(naira('1500000.5')).toBe('₦1,500,000.50')
    expect(naira(1499.9)).toBe('₦1,499.90')
    expect(coins('1234.5000000', 'USDC')).toBe('1,234.5 USDC')
  })
})
