import { ECDH, createHash, createPublicKey, verify } from 'node:crypto'

/** A WebAuthn registration as a phone returns it. Every binary field is base64url. */
export interface RegistrationJson {
  id: string
  response: { clientDataJSON: string; attestationObject: string }
}

/** A WebAuthn assertion as a phone returns it. */
export interface AssertionJson {
  id: string
  response: { authenticatorData: string; clientDataJSON: string; signature: string }
}

export interface SignedAssertion {
  authenticatorData: Uint8Array
  clientData: Uint8Array
  /** 64-byte `r || s` with a low S, the only form Stellar takes. */
  signature: Uint8Array
}

/** Where a passkey must have been used. */
export interface RelyingParty {
  id: string
  /** Websites as `https://…`, and Android apps as `android:apk-key-hash:…`. */
  origins: readonly string[]
}

export class WebAuthnError extends Error {
  override name = 'WebAuthnError'
}

const USER_PRESENT = 0x01
const USER_VERIFIED = 0x04
const HAS_CREDENTIAL = 0x40
/** Hash of the domain, flags, signature counter. */
const HEADER_BYTES = 37
const AAGUID_BYTES = 16
const P256_ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551')

function fail(reason: string): never {
  throw new WebAuthnError(reason)
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest()

function fromBase64Url(value: unknown, what: string): Buffer {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+={0,2}$/.test(value)) {
    return fail(`${what} is not base64url`)
  }
  return Buffer.from(value, 'base64url')
}

/** The challenge a passkey signed. Read before anything is checked, only to look it up. */
export function challengeIn(clientDataJSON: unknown): string {
  return String(clientDataOf(fromBase64Url(clientDataJSON, 'client data')).challenge)
}

function clientDataOf(bytes: Buffer): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(bytes.toString('utf8'))
    if (typeof parsed === 'object' && parsed !== null) return parsed as Record<string, unknown>
  } catch {
    // Refused below.
  }
  return fail('client data is not JSON')
}

function checkClientData(bytes: Buffer, type: string, challenge: string, rp: RelyingParty) {
  const data = clientDataOf(bytes)
  if (data['type'] !== type) fail('wrong kind of client data')
  if (data['challenge'] !== challenge) fail('wrong challenge')
  if (typeof data['origin'] !== 'string' || !rp.origins.includes(data['origin'])) {
    fail('wrong origin')
  }
  if (data['crossOrigin'] === true) fail('used inside another site')
}

function checkAuthenticator(data: Buffer, rp: RelyingParty) {
  if (data.length < HEADER_BYTES) fail('authenticator data is too short')
  if (!data.subarray(0, 32).equals(sha256(Buffer.from(rp.id)))) fail('wrong domain')
  const flags = data.readUInt8(32)
  if ((flags & USER_PRESENT) === 0 || (flags & USER_VERIFIED) === 0) {
    fail('used without a face, fingerprint or PIN')
  }
}

/** Throws unless `key` is an uncompressed point on the P-256 curve. The contracts don't check. */
export function validateKey(key: Uint8Array): void {
  if (key.length !== 65 || key[0] !== 0x04) fail('not an uncompressed P-256 key')
  try {
    ECDH.convertKey(key, 'prime256v1')
  } catch {
    fail('not a point on the P-256 curve')
  }
}

/** Checks a new passkey and returns its public key, uncompressed. */
export function readRegistration(
  credential: RegistrationJson,
  challenge: string,
  rp: RelyingParty
): { credentialId: string; publicKey: Uint8Array } {
  const id = fromBase64Url(credential.id, 'id')
  checkClientData(
    fromBase64Url(credential.response.clientDataJSON, 'client data'),
    'webauthn.create',
    challenge,
    rp
  )
  const attestation = decodeCbor(
    fromBase64Url(credential.response.attestationObject, 'attestation')
  ).value
  const data = attestation instanceof Map ? attestation.get('authData') : undefined
  if (!Buffer.isBuffer(data)) return fail('attestation holds no authenticator data')
  checkAuthenticator(data, rp)

  if ((data.readUInt8(32) & HAS_CREDENTIAL) === 0) fail('no passkey in the registration')
  const idAt = HEADER_BYTES + AAGUID_BYTES + 2
  if (data.length < idAt) fail('authenticator data is too short')
  const keyAt = idAt + data.readUInt16BE(idAt - 2)
  if (!data.subarray(idAt, keyAt).equals(id)) fail('the passkey id does not match')

  const key = decodeCbor(data, keyAt).value
  if (!(key instanceof Map)) return fail('no public key in the registration')
  const [x, y] = [key.get(-2), key.get(-3)]
  // Key type EC2, algorithm ES256, curve P-256.
  if (key.get(1) !== 2 || key.get(3) !== -7 || key.get(-1) !== 1) fail('not a P-256 passkey')
  if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y)) return fail('not a P-256 passkey')
  const publicKey = Buffer.concat([Buffer.from([0x04]), x, y])
  validateKey(publicKey)
  return { credentialId: id.toString('base64url'), publicKey }
}

/** Checks that a passkey signed `challenge`, and returns the parts a contract needs to check it too. */
export function readAssertion(
  credential: AssertionJson,
  challenge: string,
  publicKey: Uint8Array,
  rp: RelyingParty
): SignedAssertion {
  const clientData = fromBase64Url(credential.response.clientDataJSON, 'client data')
  checkClientData(clientData, 'webauthn.get', challenge, rp)
  const authenticatorData = fromBase64Url(
    credential.response.authenticatorData,
    'authenticator data'
  )
  checkAuthenticator(authenticatorData, rp)

  validateKey(publicKey)
  const point = Buffer.from(publicKey)
  const key = createPublicKey({
    format: 'jwk',
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: point.subarray(1, 33).toString('base64url'),
      y: point.subarray(33).toString('base64url'),
    },
  })
  const der = fromBase64Url(credential.response.signature, 'signature')
  if (!verify('sha256', Buffer.concat([authenticatorData, sha256(clientData)]), key, der)) {
    fail('the signature is not from this passkey')
  }
  return { authenticatorData, clientData, signature: compactSignature(der) }
}

/** Passkeys return DER with any S. Only called on a signature that has been verified. */
export function compactSignature(der: Uint8Array): Uint8Array {
  const bytes = Buffer.from(der)
  const integer = (at: number) => {
    const end = at + 2 + bytes.readUInt8(at + 1)
    return { value: BigInt(`0x${bytes.subarray(at + 2, end).toString('hex')}`), end }
  }
  const r = integer(2)
  const s = integer(r.end).value
  const low = s > P256_ORDER / BigInt(2) ? P256_ORDER - s : s
  return Buffer.from([r.value, low].map((n) => n.toString(16).padStart(64, '0')).join(''), 'hex')
}

type Cbor = number | string | boolean | null | Buffer | Cbor[] | Map<Cbor, Cbor>

const MAX_DEPTH = 8

/** The part of CBOR that WebAuthn uses. Lengths are always stated, and floats never appear. */
function decodeCbor(bytes: Buffer, start = 0): { value: Cbor; end: number } {
  let at = start
  const take = (count: number): Buffer => {
    if (at + count > bytes.length) fail('CBOR ends too soon')
    at += count
    return bytes.subarray(at - count, at)
  }
  const read = (depth: number): Cbor => {
    if (depth > MAX_DEPTH) fail('CBOR is nested too deeply')
    const head = take(1).readUInt8(0)
    const [major, info] = [head >> 5, head & 0x1f]
    if (major === 7) {
      if (info === 20 || info === 21) return info === 21
      if (info === 22) return null
      return fail('unsupported CBOR value')
    }
    let count = info
    if (info === 24) count = take(1).readUInt8(0)
    else if (info === 25) count = take(2).readUInt16BE(0)
    else if (info === 26) count = take(4).readUInt32BE(0)
    else if (info > 26) fail('unsupported CBOR length')
    switch (major) {
      case 0:
        return count
      case 1:
        return -1 - count
      case 2:
        return take(count)
      case 3:
        return take(count).toString('utf8')
      case 4: {
        const list: Cbor[] = []
        for (let i = 0; i < count; i += 1) list.push(read(depth + 1))
        return list
      }
      case 5: {
        const map = new Map<Cbor, Cbor>()
        for (let i = 0; i < count; i += 1) {
          const key = read(depth + 1)
          map.set(key, read(depth + 1))
        }
        return map
      }
      default:
        return fail('unsupported CBOR value')
    }
  }
  return { value: read(0), end: at }
}
