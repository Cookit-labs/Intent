import { describe, expect, it } from 'vitest'

import { covering, uncovering } from '../scramble'

const nine = () => 0.99

describe('covering a balance', () => {
  it('counts, then turns into asterisks from the left', () => {
    expect(covering('$1,284.50', 0, nine)).toBe('$1,284.50')
    expect(covering('$1,284.50', 0.2, nine)).toBe('$9,999.99')
    expect(covering('$1,284.50', 0.7, nine)).toMatch(/^\*{3}[\d,.]+$/)
    expect(covering('$1,284.50', 1, nine)).toBe('******')
  })

  it('ends the same for every amount', () => {
    expect(covering('$0.00', 1)).toBe(covering('$1,000,000.00', 1))
  })

  it('counts back to the real amount', () => {
    expect(uncovering('$1,284.50', 0, nine)).toBe('******')
    expect(uncovering('$1,284.50', 0.2, nine)).toBe('$9,999.99')
    expect(uncovering('$1,284.50', 0.75, nine)).toBe('$1,289.99')
    expect(uncovering('$1,284.50', 1, nine)).toBe('$1,284.50')
  })
})
