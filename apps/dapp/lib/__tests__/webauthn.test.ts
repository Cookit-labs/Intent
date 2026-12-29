import {
  challengeIn,
  compactSignature,
  predictStellarAddress,
  readAssertion,
  readRegistration,
  validateKey,
} from '@intent/accounts'
import { StrKey } from '@stellar/stellar-sdk'
import { describe, expect, it } from 'vitest'

import { SoftwarePasskey } from './fakes/software-passkey'

const RP = { id: 'runintent.xyz', origins: ['https://runintent.xyz', 'android:apk-key-hash:abc'] }
const CHALLENGE = Buffer.alloc(32, 7).toString('base64url')

describe('registering a passkey', () => {
  it('returns the public key the phone made', () => {
    const passkey = new SoftwarePasskey()
    const read = readRegistration(passkey.register(CHALLENGE), CHALLENGE, RP)
    expect(read.credentialId).toBe(passkey.id)
    expect(Buffer.from(read.publicKey).equals(passkey.publicKey)).toBe(true)
  })

  it('takes one made in the Android app', () => {
    const passkey = new SoftwarePasskey({ origin: 'android:apk-key-hash:abc' })
    expect(readRegistration(passkey.register(CHALLENGE), CHALLENGE, RP).credentialId).toBe(
      passkey.id
    )
  })

  it.each([
    ['another domain', { rpId: 'evil.example' }, /domain/],
    ['another site', { origin: 'https://evil.example' }, /origin/],
    ['no face or fingerprint', { flags: 0x01 }, /face/],
  ])('refuses one made with %s', (_name, options, why) => {
    const made = new SoftwarePasskey(options).register(CHALLENGE)
    expect(() => readRegistration(made, CHALLENGE, RP)).toThrow(why)
  })

  it('refuses another challenge, another id, and a cut-off attestation', () => {
    const made = new SoftwarePasskey().register(CHALLENGE)
    const other = Buffer.alloc(32, 8).toString('base64url')
    expect(() => readRegistration(made, other, RP)).toThrow(/challenge/)
    expect(() =>
      readRegistration({ ...made, id: new SoftwarePasskey().id }, CHALLENGE, RP)
    ).toThrow(/id/)
    const attestationObject = made.response.attestationObject.slice(0, 100)
    expect(() =>
      readRegistration(
        { ...made, response: { ...made.response, attestationObject } },
        CHALLENGE,
        RP
      )
    ).toThrow(/CBOR/)
  })
})

describe('signing with a passkey', () => {
  it('gives a compact signature with a low S', () => {
    const half = BigInt('0x7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8')
    const passkey = new SoftwarePasskey()
    for (let i = 0; i < 20; i += 1) {
      const { signature } = readAssertion(passkey.sign(CHALLENGE), CHALLENGE, passkey.publicKey, RP)
      expect(signature).toHaveLength(64)
      const s = BigInt(`0x${Buffer.from(signature).subarray(32).toString('hex')}`)
      expect(s <= half).toBe(true)
    }
  })

  it('pads short numbers', () => {
    const compact = Buffer.from(compactSignature(Buffer.from('3006020101020102', 'hex')))
    expect(compact.toString('hex')).toBe('1'.padStart(64, '0') + '2'.padStart(64, '0'))
  })

  it('refuses another passkey, another challenge, and a registration', () => {
    const [passkey, other] = [new SoftwarePasskey(), new SoftwarePasskey()]
    const signed = passkey.sign(CHALLENGE)
    expect(() => readAssertion(signed, CHALLENGE, other.publicKey, RP)).toThrow(/signature/)
    expect(() => readAssertion(signed, 'other', passkey.publicKey, RP)).toThrow(/challenge/)
    const clientDataJSON = passkey.register(CHALLENGE).response.clientDataJSON
    const mixed = { ...signed, response: { ...signed.response, clientDataJSON } }
    expect(() => readAssertion(mixed, CHALLENGE, passkey.publicKey, RP)).toThrow(/kind/)
    expect(challengeIn(clientDataJSON)).toBe(CHALLENGE)
  })

  it('refuses a key that is not on the curve', () => {
    const bad = Buffer.alloc(65, 1)
    bad[0] = 4
    expect(() => validateKey(bad)).toThrow(/curve/)
  })
})

describe('the account address', () => {
  it('comes from the passkey, the factory and the network', () => {
    const [a, b] = [new SoftwarePasskey().publicKey, new SoftwarePasskey().publicKey]
    const factory = StrKey.encodeContract(Buffer.alloc(32, 9))
    const address = predictStellarAddress(factory, a, 'Test SDF Network ; September 2015')
    expect(StrKey.isValidContract(address)).toBe(true)
    expect(predictStellarAddress(factory, a, 'Test SDF Network ; September 2015')).toBe(address)
    expect(predictStellarAddress(factory, b, 'Test SDF Network ; September 2015')).not.toBe(address)
    expect(predictStellarAddress(factory, a, 'another network')).not.toBe(address)
  })
})
