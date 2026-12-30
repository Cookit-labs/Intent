import { getRandomBytesAsync } from 'expo-crypto'
import { getEnrolledLevelAsync, SecurityLevel } from 'expo-local-authentication'
import { Platform } from 'react-native'
import { Passkey } from 'react-native-passkey'

import { passkeyProblem, Problem } from './errors'
import type { PasskeyDevice } from './flow'
import type { Registration } from './types'

/** Passkeys belong to this domain, which vouches for the app in its `/.well-known` files. */
const domain: unknown = process.env.EXPO_PUBLIC_PASSKEY_RP_ID
const RP = {
  id: typeof domain === 'string' && domain !== '' ? domain : 'runintent.xyz',
  name: 'Intent',
}
/** P-256, the only curve the account contract verifies. */
const ES256 = { type: 'public-key', alg: -7 } as const

function supported(): boolean {
  return Platform.OS === 'ios' ? parseInt(Platform.Version, 10) >= 16 : Passkey.isSupported()
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

async function create(
  challenge: string,
  name: string,
  recovery?: { exclude: string[] }
): Promise<Registration> {
  // Random, so it says nothing about the person. The account is found by the credential's id.
  const user = { id: base64Url(await getRandomBytesAsync(32)), name, displayName: name }
  const request = {
    challenge,
    rp: RP,
    user,
    pubKeyCredParams: [ES256],
    attestation: 'none' as const,
    excludeCredentials: (recovery?.exclude ?? []).map((id) => ({
      type: 'public-key' as const,
      id,
    })),
    authenticatorSelection: {
      authenticatorAttachment:
        recovery === undefined ? ('platform' as const) : ('cross-platform' as const),
      residentKey: 'required' as const,
      requireResidentKey: true,
      userVerification: 'required' as const,
    },
  }
  try {
    // iOS ignores the attachment, so the main passkey names the platform there. For a recovery
    // passkey its sheet offers both another device by QR code and a hardware key.
    return recovery === undefined
      ? await Passkey.createPlatformKey(request)
      : await Passkey.create(request)
  } catch (e) {
    throw passkeyProblem(e)
  }
}

export const passkeyDevice: PasskeyDevice = {
  async ensureReady() {
    if (!supported()) throw new Problem('unsupported')
    // Asked up front: without a screen lock each phone fails the prompt in its own way.
    if ((await getEnrolledLevelAsync()) === SecurityLevel.NONE) throw new Problem('no-screen-lock')
  },

  createMain: (challenge) => create(challenge, 'Intent'),

  createRecovery: (challenge, exclude) => create(challenge, 'Intent recovery', { exclude }),

  async sign(challenge, credentialId) {
    try {
      return await Passkey.get({
        challenge,
        rpId: RP.id,
        userVerification: 'required',
        ...(credentialId === undefined
          ? {}
          : { allowCredentials: [{ type: 'public-key', id: credentialId }] }),
      })
    } catch (e) {
      throw passkeyProblem(e)
    }
  },
}
