import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto'

import type { AssertionJson, RegistrationJson } from '@intent/accounts'

const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest()

function cborHead(major: number, count: number): Buffer {
  if (count < 24) return Buffer.from([(major << 5) | count])
  if (count < 256) return Buffer.from([(major << 5) | 24, count])
  return Buffer.from([(major << 5) | 25, count >> 8, count & 0xff])
}
const cborBytes = (value: Buffer) => Buffer.concat([cborHead(2, value.length), value])
const cborText = (value: string) =>
  Buffer.concat([cborHead(3, value.length), Buffer.from(value, 'utf8')])

export interface PasskeyOptions {
  rpId?: string
  origin?: string
  /** User present 0x01, user verified 0x04. */
  flags?: number
}

/** What a phone's passkey does, in software. */
export class SoftwarePasskey {
  readonly credentialId = randomBytes(16)
  readonly publicKey: Buffer
  private readonly key: KeyObject

  constructor(private readonly options: PasskeyOptions = {}) {
    const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    this.key = pair.privateKey
    this.publicKey = pair.publicKey.export({ type: 'spki', format: 'der' }).subarray(-65)
  }

  get id(): string {
    return this.credentialId.toString('base64url')
  }

  register(challenge: string): RegistrationJson {
    const cose = Buffer.concat([
      cborHead(5, 5),
      ...[1, 2, 3].map((n) => Buffer.from([n])),
      Buffer.from([0x26, 0x20, 0x01, 0x21]),
      cborBytes(this.publicKey.subarray(1, 33)),
      Buffer.from([0x22]),
      cborBytes(this.publicKey.subarray(33)),
    ])
    const length = Buffer.alloc(2)
    length.writeUInt16BE(this.credentialId.length)
    const authData = Buffer.concat([
      this.header(0x40),
      Buffer.alloc(16),
      length,
      this.credentialId,
      cose,
    ])
    const attestation = Buffer.concat([
      cborHead(5, 3),
      cborText('fmt'),
      cborText('none'),
      cborText('attStmt'),
      cborHead(5, 0),
      cborText('authData'),
      cborBytes(authData),
    ])
    return {
      id: this.id,
      response: {
        clientDataJSON: this.clientData('webauthn.create', challenge).toString('base64url'),
        attestationObject: attestation.toString('base64url'),
      },
    }
  }

  sign(challenge: string): AssertionJson {
    const authenticatorData = this.header(0)
    const clientData = this.clientData('webauthn.get', challenge)
    const signature = sign(
      'sha256',
      Buffer.concat([authenticatorData, sha256(clientData)]),
      this.key
    )
    return {
      id: this.id,
      response: {
        authenticatorData: authenticatorData.toString('base64url'),
        clientDataJSON: clientData.toString('base64url'),
        signature: signature.toString('base64url'),
      },
    }
  }

  private header(more: number): Buffer {
    const flags = (this.options.flags ?? 0x05) | more
    return Buffer.concat([
      sha256(this.options.rpId ?? 'runintent.xyz'),
      Buffer.from([flags, 0, 0, 0, 0]),
    ])
  }

  private clientData(type: string, challenge: string): Buffer {
    const origin = this.options.origin ?? 'https://runintent.xyz'
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  }
}
