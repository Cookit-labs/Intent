import { describe, expect, it } from 'vitest'

import { androidAppLinks, relyingParty } from '../accounts/chain'

const hash = Buffer.alloc(32, 0xab)
const env = {
  PASSKEY_RP_ID: 'test.example',
  PASSKEY_ORIGINS: ` android:apk-key-hash:${hash.toString('base64url')} , `,
}

describe('where passkeys may be used', () => {
  it('is runintent.xyz alone unless set', () => {
    expect(relyingParty({})).toEqual({ id: 'runintent.xyz', origins: ['https://runintent.xyz'] })
    expect(androidAppLinks({})).toEqual([])
  })

  it('names the same Android certificate to the phone', () => {
    expect(relyingParty(env).origins).toHaveLength(2)
    expect(androidAppLinks(env)).toMatchObject([
      {
        relation: [
          'delegate_permission/common.handle_all_urls',
          'delegate_permission/common.get_login_creds',
        ],
        target: { sha256_cert_fingerprints: [Array(32).fill('AB').join(':')] },
      },
    ])
  })
})
