import { describe, expect, it } from 'vitest'

import type { QueryFn } from '../server/db'
import { createSponsorTurns } from '../server/sponsor-turns'
import { takeSponsorTurn } from '../sponsor/sponsor-turn'

/** In-memory `sponsor_turns`, where a turn never runs out by itself. */
function fakeTurnsDb(): QueryFn {
  let holder: string | undefined
  return async (sql, params = []) => {
    const [, , asking] = params as string[]
    if (sql.startsWith('INSERT')) {
      if (holder !== undefined) return { rows: [] }
      holder = asking
      return { rows: [{ holder }] }
    }
    if (sql.startsWith('DELETE') && holder === asking) holder = undefined
    return { rows: [] }
  }
}

function horizon(start: number) {
  const state = { sequence: start, status: 200 }
  const fetchImpl = (async () =>
    Response.json({ sequence: String(state.sequence) }, { status: state.status })) as typeof fetch
  return { state, fetchImpl }
}

describe('takeSponsorTurn', () => {
  it('gives two payments sent together different numbers', async () => {
    const turns = createSponsorTurns(fakeTurnsDb())
    const { state, fetchImpl } = horizon(10)
    const send = async () => {
      const turn = await takeSponsorTurn('G', 'testnet', { turns, fetchImpl, pollMs: 1 })
      if (turn === undefined) throw new Error('busy')
      await new Promise((resolve) => setTimeout(resolve, 5))
      state.sequence = Number(turn.sequence)
      await turn.release()
      return turn.sequence
    }
    const numbers = await Promise.all([send(), send(), send()])
    // Whoever asks first once the sponsor is free goes next, so the order is not fixed.
    expect(numbers.sort((a, b) => Number(a - b))).toEqual([BigInt(11), BigInt(12), BigInt(13)])
  })

  it('gives up when the sponsor stays busy', async () => {
    const turns = createSponsorTurns(fakeTurnsDb())
    const { fetchImpl } = horizon(10)
    const options = { turns, fetchImpl, waitMs: 10, pollMs: 1 }
    expect(await takeSponsorTurn('G', 'testnet', options)).toBeDefined()
    expect(await takeSponsorTurn('G', 'testnet', options)).toBeUndefined()
  })

  it('gives the turn back when the number cannot be read', async () => {
    const turns = createSponsorTurns(fakeTurnsDb())
    const { state, fetchImpl } = horizon(10)
    const options = { turns, fetchImpl, waitMs: 10, pollMs: 1 }
    state.status = 503
    await expect(takeSponsorTurn('G', 'testnet', options)).rejects.toThrow('503')
    state.status = 200
    expect(await takeSponsorTurn('G', 'testnet', options)).toMatchObject({ sequence: BigInt(11) })
  })
})
