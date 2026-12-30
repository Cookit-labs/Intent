import { describe, expect, it } from 'vitest'

import { haveLine, heldOf, holdingsLine, mainCoin, tooMuch } from '../held'

const COINS = [
  { code: 'USDC', amount: '2.5', usd: '2.50' },
  { code: 'XLM', amount: '1000', usd: '110.00' },
]

describe('what is held', () => {
  it('is each coin on its own, never the total', () => {
    expect(heldOf(COINS, 'XLM')).toBe('1000')
    expect(heldOf(COINS, 'EURC')).toBe('0')
    expect(haveLine(COINS, 'XLM')).toBe('You have 1,000 XLM')
    expect(haveLine(COINS, 'EURC')).toBe('You have 0 EURC')
  })

  it('is not guessed while it is unknown', () => {
    expect(heldOf(undefined, 'XLM')).toBeUndefined()
    expect(haveLine(undefined, 'XLM')).toBeUndefined()
    expect(tooMuch(undefined, 'XLM', '5')).toBeUndefined()
  })

  it('starts a payment with the coin worth most', () => {
    expect(mainCoin(COINS)).toBe('XLM')
    expect(mainCoin([])).toBe('USDC')
    expect(mainCoin(undefined)).toBe('USDC')
  })

  it('stops an amount above it', () => {
    expect(tooMuch(COINS, 'USDC', '2.5')).toBeUndefined()
    expect(tooMuch(COINS, 'USDC', '2.5000001')).toBe('You have 2.5 USDC, which is less than that.')
  })

  it('is told in the chat with the total', () => {
    expect(holdingsLine('112.50', COINS)).toBe('You have $112.50: 2.5 USDC and 1,000 XLM.')
    expect(holdingsLine('0.00', [])).toBe("You don't have any coins yet.")
    expect(holdingsLine(undefined, COINS)).toBe('You have 2.5 USDC and 1,000 XLM.')
    expect(holdingsLine('5.00', undefined)).toBe('You have $5.00.')
    expect(holdingsLine(undefined, undefined)).toBe("I can't read your balance right now.")
  })
})
