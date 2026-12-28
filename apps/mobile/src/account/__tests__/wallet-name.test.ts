import { describe, expect, it } from 'vitest'

import { cleanName, nameKey } from '../wallet-name'

describe('wallet name', () => {
  it('tidies what was typed, and keeps it short', () => {
    expect(cleanName('  Rent   money ')).toBe('Rent money')
    expect(cleanName('   ')).toBe('')
    expect([...cleanName('😀'.repeat(30))]).toHaveLength(20)
  })

  it('makes a key the phone can store, one for each account', () => {
    expect(nameKey('SAMPLE ACCOUNT, X')).toMatch(/^[\w.-]+$/)
    expect(nameKey('CA')).not.toBe(nameKey('CB'))
    expect(nameKey(undefined)).toBe('wallet-name.')
  })
})
