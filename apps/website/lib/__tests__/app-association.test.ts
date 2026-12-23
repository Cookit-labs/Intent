import { describe, expect, it } from 'vitest'

import { androidAssetLinks, appleAssociation, associationResponse } from '../app-association'

const CERT = Array.from({ length: 32 }, () => 'AB').join(':')

describe('app association files', () => {
  it('names the app for Apple', () => {
    expect(appleAssociation('ABCDE12345')).toEqual({
      webcredentials: { apps: ['ABCDE12345.xyz.runintent.app'] },
    })
  })

  it('lists every Android certificate, with the passkey permission', () => {
    const [link] = androidAssetLinks(`${CERT}, ${CERT.toLowerCase()}`) ?? []
    expect(link?.target.sha256_cert_fingerprints).toEqual([CERT, CERT])
    expect(link?.relation).toContain('delegate_permission/common.get_login_creds')
  })

  it.each([undefined, '', 'nope', `${CERT},nope`])('refuses the certificates %s', (value) => {
    expect(androidAssetLinks(value)).toBeUndefined()
  })

  it.each([undefined, '', 'short'])('refuses the team id %s', (value) => {
    expect(appleAssociation(value)).toBeUndefined()
  })

  it('answers 404 until it is configured, and JSON after', async () => {
    expect(associationResponse(undefined).status).toBe(404)
    const response = associationResponse({ ok: true })
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toEqual({ ok: true })
  })
})
