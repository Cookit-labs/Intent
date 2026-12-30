import { describe, expect, it } from 'vitest'

import { loadActivity } from '../activity'
import type { Order, Race } from '../api'

const ORDER: Order = {
  id: 'o1',
  status: 'paid',
  coin: 'usdc',
  amount: '20.0000000',
  amountNgn: '30000',
  rate: '1500',
  bankName: 'Access Bank',
  accountName: 'ADA OBI',
  accountMask: '••••6789',
  paymentHash: 'p',
  createdAt: '2026-12-20T10:00:00Z',
}
const RACE: Race = {
  raceId: 'r1',
  startedAt: '2026-12-21T10:00:00Z',
  tokenIn: 'XLM',
  tokenOut: 'USDC',
  sizeUsd: 12.5,
  winner: 'a',
  executedHash: 'h',
  executedOk: true,
}

describe('activity', () => {
  it('puts off-ramps and signed swaps together, newest first', async () => {
    const unsigned = { ...RACE, raceId: 'r2', executedHash: null }
    const items = await loadActivity(
      { orders: () => Promise.resolve([ORDER]), races: () => Promise.resolve([RACE, unsigned]) },
      'C'
    )
    expect(items.map((item) => [item.title, item.amount])).toEqual([
      ['XLM to USDC', '$12.50'],
      ['Off-ramp to Access Bank', '₦30,000.00'],
    ])
    expect(items[1]?.detail).toBe('Paid · 20 USDC')
    expect(items.map((item) => item.hash)).toEqual(['h', 'p'])
  })

  it('leaves out a swap that failed, and tells two tries of one plan apart', async () => {
    const failed = { ...RACE, executedHash: 'f', executedOk: false }
    const again = { ...RACE, executedHash: 'h2' }
    const items = await loadActivity(
      { orders: () => Promise.resolve([]), races: () => Promise.resolve([failed, RACE, again]) },
      'C'
    )
    expect(items).toHaveLength(2)
    expect(new Set(items.map((item) => item.id)).size).toBe(2)
  })
})
