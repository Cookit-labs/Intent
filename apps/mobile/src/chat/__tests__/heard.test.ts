import { describe, expect, it } from 'vitest'

import { clock, isSilent, loudness, MAX_MESSAGE, squeeze, tidy } from '../heard'
import { readPay } from '../pay'
import { readLocally } from '../understand'

describe('what was said', () => {
  it.each([
    ['swap 50 x l m to u s d c', 'swap 50 XLM to USDC'],
    ['swap 50 X.L.M to US DC', 'swap 50 XLM to USDC'],
    ['swap 50 xlm to usdc', 'swap 50 XLM to USDC'],
    ['off ramp 20 USDC to my bank', 'off-ramp 20 USDC to my bank'],
  ])('writes %s as %s', (said, text) => {
    expect(tidy(said)).toBe(text)
  })

  it('can be read as an order, with the full stop speech ends in', () => {
    expect(readLocally(tidy('Off ramp 20 us dc to my bank'))).toEqual({
      kind: 'offramp',
      amount: '20',
    })
    expect(readPay(tidy('Send 10 USDC to Bola.'))).toMatchObject({ who: 'Bola', amount: '10' })
  })

  it('stays within the limit', () => {
    expect(tidy('a'.repeat(600))).toHaveLength(MAX_MESSAGE)
  })
})

describe('the waveform', () => {
  it('goes from silent to loudest', () => {
    expect([undefined, -160, -50, -25, 0, 3].map(loudness)).toEqual([0, 0, 0, 0.5, 1, 1])
  })

  it('knows when nobody spoke', () => {
    expect(isSilent([])).toBe(true)
    expect(isSilent([0, 0.1, 0.05])).toBe(true)
    expect(isSilent([0, 0.6, 0])).toBe(false)
  })

  it('keeps its shape when it is squeezed', () => {
    expect(squeeze([0, 1, 0, 0, 0.5, 0], 3)).toEqual([0.5, 0, 0.25])
    expect(squeeze([0.2], 3)).toEqual([0.2])
  })

  it('tells the time', () => {
    expect([0, 9.7, 60, 75].map(clock)).toEqual(['0:00', '0:09', '1:00', '1:15'])
  })
})
