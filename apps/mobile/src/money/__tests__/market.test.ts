import { describe, expect, it, vi } from 'vitest'

import { loadMarket, moved, priced, readMarket, readMonth } from '../market'

const HOUR = 3_600_000

describe('market', () => {
  it('reads each coin, and drops one it cannot', () => {
    const market = readMarket(
      [
        {
          id: 'stellar',
          current_price: 0.12,
          price_change_percentage_24h: -1.5,
          sparkline_in_7d: { price: [0.1, null, 0.11] },
        },
        { id: 'solana', current_price: null, price_change_percentage_24h: 2 },
        { id: 'not-listed', current_price: 1, price_change_percentage_24h: 2 },
      ],
      10 * HOUR
    )
    expect(market).toEqual({
      XLM: {
        now: 0.12,
        change: -1.5,
        week: [
          { at: 8 * HOUR, price: 0.1 },
          { at: 9 * HOUR, price: 0.11 },
          { at: 10 * HOUR, price: 0.12 },
        ],
      },
    })
  })

  it('gives nothing for an unexpected answer', async () => {
    expect(readMarket({ status: 429 }, 0)).toEqual({})
    expect(readMonth(null)).toEqual([])
    const send = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 429 })))
    expect(await loadMarket(send)).toEqual({})
  })

  it('always keeps the newest price of a month', () => {
    const prices = Array.from({ length: 20 }, (_, i) => [i, i + 1])
    expect(readMonth({ prices }).map(({ price }) => price)).toEqual([2, 8, 14, 20])
  })

  it('writes prices of every size', () => {
    expect([49796, 60.388, 0.115167, 0.00916558].map(priced)).toEqual([
      '$49,796.00',
      '$60.39',
      '$0.1152',
      '$0.009166',
    ])
    expect(moved(-1.234)).toBe('−1.23%')
  })
})
