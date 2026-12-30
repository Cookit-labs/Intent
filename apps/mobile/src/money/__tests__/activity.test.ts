import { describe, expect, it } from 'vitest'

import { loadActivity } from '../activity'
import type { Order, Race, Transfer } from '../api'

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

const IN: Transfer = {
  id: 't1',
  direction: 'in',
  code: 'XLM',
  amount: '1000',
  other: 'GAJ74DICAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFRIEND',
  hash: 'in',
  at: '2026-12-22T10:00:00.000Z',
}
const nothing = {
  orders: () => Promise.resolve<Order[]>([]),
  races: () => Promise.resolve<Race[]>([]),
  transfers: () => Promise.resolve<Transfer[]>([]),
}

describe('activity', () => {
  it('shows a deposit and a payment', async () => {
    const out: Transfer = { ...IN, id: 't2', direction: 'out', amount: '3.5', hash: 'out' }
    const items = await loadActivity(
      {
        ...nothing,
        transfers: () => Promise.resolve([IN, { ...out, at: '2026-12-23T10:00:00Z' }]),
      },
      'C'
    )
    expect(items.map(({ kind, title, detail, amount }) => [kind, title, detail, amount])).toEqual([
      ['out', 'Sent XLM', 'To GAJ74D…FRIEND', '-3.5 XLM'],
      ['in', 'Received XLM', 'From GAJ74D…FRIEND', '+1,000 XLM'],
    ])
    expect(items[1]).toMatchObject({ hash: 'in', coin: 'XLM' })
  })

  it('says nothing of a sender it was not told', async () => {
    const [item] = await loadActivity(
      { ...nothing, transfers: () => Promise.resolve([{ ...IN, other: '' }]) },
      'C'
    )
    expect(item?.detail).toBe('Deposit')
  })

  it('shows both halves of a swap as one', async () => {
    const swap = { hash: 's', other: 'CPOOL' }
    const items = await loadActivity(
      {
        ...nothing,
        transfers: () =>
          Promise.resolve([
            { ...IN, ...swap, id: 'a', code: 'USDC', amount: '7.5' },
            { ...IN, ...swap, id: 'b', direction: 'out', amount: '20' },
          ]),
      },
      'C'
    )
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ kind: 'swap', title: 'XLM to USDC', amount: '+7.5 USDC' })
  })

  it('never shows an off-ramp or an agent swap a second time', async () => {
    const order = { ...ORDER, depositAddress: 'GDEPOSIT' }
    const unknown: Order = { ...ORDER, id: 'o2', depositAddress: 'GOTHER', paymentHash: '' }
    const paid = { ...IN, direction: 'out' as const, code: 'USDC', amount: '20' }
    const items = await loadActivity(
      {
        orders: () => Promise.resolve([order, unknown]),
        races: () => Promise.resolve([RACE]),
        transfers: () =>
          Promise.resolve([
            { ...paid, id: 'a', hash: 'p' },
            { ...paid, id: 'b', hash: 'not known yet', other: 'GOTHER' },
            { ...paid, id: 'c', hash: 'h' },
          ]),
      },
      'C'
    )
    expect(items.map(({ kind }) => kind)).toEqual(['swap', 'offramp', 'offramp'])
  })

  it('puts off-ramps and signed swaps together, newest first', async () => {
    const unsigned = { ...RACE, raceId: 'r2', executedHash: null }
    const items = await loadActivity(
      {
        ...nothing,
        orders: () => Promise.resolve([ORDER]),
        races: () => Promise.resolve([RACE, unsigned]),
      },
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
      { ...nothing, races: () => Promise.resolve([failed, RACE, again]) },
      'C'
    )
    expect(items).toHaveLength(2)
    expect(new Set(items.map((item) => item.id)).size).toBe(2)
  })
})
