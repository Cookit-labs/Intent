import { describe, expect, it } from 'vitest'

import { isIntentAddress, recipientKind, shortAddress } from '../recipient'

/** Made with the Stellar SDK, so the checksum here is held to its. */
const CONTRACTS = [
  'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4',
  'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR',
  'CD7777777777777777777777777777777777777777777777777767GY',
]
const ACCOUNT = 'GADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOZPI'

describe('recipients', () => {
  it.each(CONTRACTS)('knows the Intent address %s', (address) => {
    expect(recipientKind(` ${address} `)).toBe('intent')
  })

  it('catches one wrong letter anywhere in an Intent address', () => {
    const address = CONTRACTS[1] ?? ''
    for (let i = 1; i < address.length; i += 1) {
      const wrong = address.slice(0, i) + (address[i] === 'A' ? 'B' : 'A') + address.slice(i + 1)
      expect(isIntentAddress(wrong)).toBe(false)
    }
  })

  it.each([
    [ACCOUNT, 'account'],
    ['deon.xlm', 'name'],
    ['pay.deon.xlm', 'name'],
    ['deon*example.com', 'name'],
    ['deon', undefined],
    ['my friend', undefined],
    ['', undefined],
  ])('reads %s as %s', (typed, kind) => {
    expect(recipientKind(typed)).toBe(kind)
  })

  it('shortens an address to both ends', () => {
    expect(shortAddress(ACCOUNT)).toMatch(/^G.{5}….{6}$/)
    expect(shortAddress('deon.xlm')).toBe('deon.xlm')
  })
})
