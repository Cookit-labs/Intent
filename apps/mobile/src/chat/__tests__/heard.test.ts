import { describe, expect, it } from 'vitest'

import { join, MAX_MESSAGE, voiceProblem } from '../heard'
import { readLocally } from '../understand'

describe('what was said', () => {
  it.each([
    ['swap 50 x l m to u s d c', 'swap 50 XLM to USDC'],
    ['swap 50 X.L.M. to US DC', 'swap 50 XLM to USDC'],
    ['swap 50 xlm to usdc', 'swap 50 XLM to USDC'],
    ['off ramp 20 USDC to my bank', 'off-ramp 20 USDC to my bank'],
  ])('writes %s as %s', (said, text) => {
    expect(join('', said)).toBe(text)
  })

  it('can be read as an order', () => {
    expect(readLocally(join('', 'Off ramp 20 us dc to my bank'))).toEqual({
      kind: 'offramp',
      amount: '20',
    })
  })

  it('goes after what was typed, within the limit', () => {
    expect(join('Swap 50 ', ' XLM')).toBe('Swap 50 XLM')
    expect(join('a'.repeat(499), 'more')).toHaveLength(MAX_MESSAGE)
  })

  it('explains a failure, but not one the person chose', () => {
    expect(voiceProblem('aborted')).toBeUndefined()
    expect(voiceProblem('not-allowed')).toContain('settings')
    expect(voiceProblem('anything else')).toContain('type instead')
  })
})
