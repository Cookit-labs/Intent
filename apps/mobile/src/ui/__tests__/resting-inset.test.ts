import { describe, expect, it } from 'vitest'

import { restingInset } from '../resting-inset'

describe('the room kept at the bottom of the screen', () => {
  it('leaves out the keyboard, which some phones count in it', () => {
    expect(restingInset(295.6, 24)).toBe(24)
  })

  it('is what the phone says now when it is less, or when the start is unknown', () => {
    expect(restingInset(0, 24)).toBe(0)
    expect(restingInset(34, undefined)).toBe(34)
  })
})
