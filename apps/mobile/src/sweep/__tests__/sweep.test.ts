import { describe, expect, it, vi } from 'vitest'

import { Problem } from '../../account/errors'
import { createSweepApi, gained, movable, settled, total, type SmallCoin } from '../sweep'

const coin = (id: string, usd: string, xlm: string, why?: string): SmallCoin => ({
  id,
  chain: 'sui',
  code: 'SUI',
  amount: '1',
  usd,
  xlm,
  ...(why === undefined ? {} : { why }),
})
const COINS = [
  coin('a', '0.1', '0.79'),
  coin('b', '0.52', '4.4'),
  coin('c', '0.02', '0', 'Too small.'),
]

describe('small coins', () => {
  it('leaves out what cannot be moved', () => {
    expect(movable(COINS).map(({ id }) => id)).toEqual(['a', 'b'])
  })

  it('adds up only the chosen ones, to the last digit', () => {
    expect(total(COINS, new Set(['a', 'b', 'c']))).toEqual({ usd: '0.62', xlm: '5.19' })
    expect(total(COINS, new Set())).toEqual({ usd: '0', xlm: '0' })
  })

  it('counts only what arrived, and is over once nothing is on its way', () => {
    const moves = [
      { id: 'a', state: 'done', xlm: '0.78' },
      { id: 'b', state: 'returned' },
    ] as const
    expect(gained(moves)).toBe('0.78')
    expect(settled(moves)).toBe(true)
    expect(settled([...moves, { id: 'c', state: 'moving' }])).toBe(false)
    expect(settled([])).toBe(false)
  })
})

describe('sweep api', () => {
  it('has none when the backend has no such route yet', async () => {
    const api = createSweepApi(vi.fn(() => Promise.resolve(new Response('', { status: 404 }))))
    expect(await api.coins()).toEqual([])
  })

  it('asks for what is worth less than five dollars', async () => {
    const call = vi.fn(() => Promise.resolve(Response.json({ coins: COINS })))
    expect(await createSweepApi(call).coins()).toEqual(COINS)
    expect(call).toHaveBeenCalledWith('/sweep/coins?under=5', { method: 'GET' })
  })

  it('does not take an answer it cannot read for progress', async () => {
    const api = createSweepApi(vi.fn(() => Promise.resolve(Response.json({}))))
    await expect(api.moves('s')).rejects.toBeInstanceOf(Problem)
  })
})
