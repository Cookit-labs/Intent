import { describe, expect, it } from 'vitest'

import { accountUrl, txUrl } from '../explorer'

const HASH = 'ab'.repeat(32)

describe('explorer links', () => {
  it('opens the network the payment was on', () => {
    expect(txUrl(HASH, true)).toBe(`https://stellar.expert/explorer/public/tx/${HASH}`)
    expect(txUrl(HASH, false)).toContain('/testnet/tx/')
  })

  it('tells an account from a contract', () => {
    expect(accountUrl(`G${'A'.repeat(55)}`, true)).toContain('/public/account/G')
    expect(accountUrl(`C${'A'.repeat(55)}`, true)).toContain('/public/contract/C')
  })

  it('makes no link from anything else', () => {
    expect(txUrl('../account/x', true)).toBeUndefined()
    expect(accountUrl('ada.xlm', true)).toBeUndefined()
  })
})
