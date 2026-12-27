import { describe, expect, it } from 'vitest'

import { EMPTY_RACE, endRace, raceReducer, readFrames, type Frame } from '../race-state'

const ROUTE = {
  source: 'horizon',
  from: { code: 'XLM' },
  to: { code: 'USDC' },
  sendAmount: '500000000',
  destAmount: '60000000',
}
const agent = (key: string) => ({ key, name: key.toUpperCase(), model: 'm' })
const proposal = (key: string, mode: 'fill' | 'rest' = 'fill'): Frame => ({
  type: 'competition:proposal',
  proposal: {
    agent: key,
    reasoning: 'Because.',
    projectedAvgPriceUsd: 0.12,
    projectedSlippagePct: -0.5,
    executionMode: mode,
  },
  route: ROUTE,
})
const STARTED: Frame = {
  type: 'competition:started',
  competitionId: 'race-1',
  agents: [agent('a'), agent('b'), agent('c')],
}

describe('race', () => {
  it('offers a swap to approve only for a plan that is one', () => {
    const race = [STARTED, proposal('a'), proposal('b', 'rest')].reduce(raceReducer, EMPTY_RACE)
    expect(race.id).toBe('race-1')
    expect(race.entries[0]?.quote).toEqual(ROUTE)
    expect(race.entries[0]?.price).toBe('$0.1200 each, 0.5% better than the market')
    expect(race.entries[1]).toMatchObject({ state: 'answered' })
    expect(race.entries[1]?.quote).toBeUndefined()
    expect(race.entries[2]?.state).toBe('thinking')
  })

  it('leaves nobody thinking when the stream ends', () => {
    const some = endRace([STARTED, proposal('a')].reduce(raceReducer, EMPTY_RACE))
    expect(some).toMatchObject({ done: true })
    expect(some.error).toBeUndefined()
    expect(some.entries.map((entry) => entry.state)).toEqual(['answered', 'failed', 'failed'])
    expect(endRace(raceReducer(EMPTY_RACE, STARTED)).error).toContain('No agent answered')
  })

  it('ignores frames it does not know', () => {
    const odd = { type: 'competition:talk' } as unknown as Frame
    expect(raceReducer(EMPTY_RACE, odd)).toBe(EMPTY_RACE)
  })

  it('reads frames cut anywhere, letters included, and skips a broken one', async () => {
    const text = `data: ${JSON.stringify(STARTED)}\n\ndata: {oops\n\ndata: {"type":"competition:error","message":"₦"}\n\n`
    const bytes = new TextEncoder().encode(text)
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 1) controller.enqueue(bytes.slice(i, i + 1))
        controller.close()
      },
    })
    const frames: Frame[] = []
    await readFrames(body, (frame) => frames.push(frame))
    expect(frames).toEqual([STARTED, { type: 'competition:error', message: '₦' }])
  })
})
