import {
  WebAuthnError,
  challengeIn,
  readAssertion,
  readRegistration,
  type AssertionJson,
  type RegistrationJson,
} from '@intent/accounts'
import { activeNetwork } from '@intent/config'

import { relyingParty } from './chain'
import type { AccountStore, SmartAccount } from './store'

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}

/** Whether a body holds a passkey's answer, with every named part as text. */
function shaped(credential: unknown, parts: readonly string[]): boolean {
  const { id, response } = record(credential)
  return typeof id === 'string' && parts.every((part) => typeof record(response)[part] === 'string')
}

export const isAssertion = (credential: unknown): credential is AssertionJson =>
  shaped(credential, ['authenticatorData', 'clientDataJSON', 'signature'])

const isRegistration = (credential: unknown): credential is RegistrationJson =>
  shaped(credential, ['attestationObject', 'clientDataJSON'])

/** Undefined for anything that isn't a genuine answer to a challenge we gave out. */
export async function newPasskey(
  store: AccountStore,
  credential: unknown
): Promise<{ credentialId: string; publicKey: Uint8Array } | undefined> {
  if (!isRegistration(credential)) return undefined
  try {
    const challenge = challengeIn(credential.response.clientDataJSON)
    if (!(await store.takeChallenge(challenge))) return undefined
    return readRegistration(credential, challenge, relyingParty())
  } catch (e) {
    if (e instanceof WebAuthnError) return undefined
    throw e
  }
}

/** Whose passkey answered a challenge we gave out. */
export async function whoSigned(
  store: AccountStore,
  credential: unknown
): Promise<SmartAccount | 'no_account' | undefined> {
  if (!isAssertion(credential)) return undefined
  try {
    const challenge = challengeIn(credential.response.clientDataJSON)
    if (!(await store.takeChallenge(challenge))) return undefined
    const account = await store.byCredential(credential.id, activeNetwork())
    if (account === undefined) return 'no_account'
    readAssertion(credential, challenge, account.publicKey, relyingParty())
    return account
  } catch (e) {
    if (e instanceof WebAuthnError) return undefined
    throw e
  }
}
