import { Problem } from '../account/errors'
import type { PasskeyDevice } from '../account/flow'
import type { Assertion, SessionStore } from '../account/types'

import type { MoneyApi, Spend } from './api'

export interface Receipt {
  hash?: string
  /** What to follow small coins by, on their way to becoming XLM. */
  sweepId?: string
}

/**
 * One payment, from build to passkey to submit. Call it again to retry.
 *
 * Once it is signed and sent, a lost answer says nothing about whether it went through. So a retry
 * then sends the very same signed payment, which the network accepts once at most, and never builds
 * a second one.
 *
 * `onSending` hears when the passkey is done and the payment is on its way.
 */
export function createSpend(
  {
    api,
    passkey,
    store,
  }: { api: Pick<MoneyApi, 'build' | 'submit'>; passkey: PasskeyDevice; store: SessionStore },
  spend: Spend,
  raceId?: string
): (onSending?: () => void) => Promise<Receipt> {
  let signed: { envelope: string; credential: Assertion } | undefined
  let unsure = false

  return async (onSending) => {
    if (signed === undefined) {
      await passkey.ensureReady()
      const session = await store.load()
      if (session === undefined) throw new Problem('signed-out')
      if (session.recovery?.here === true) {
        throw new Problem('refused', {
          message: "This phone can't pay until its wait is over. Nothing was sent.",
        })
      }
      const built = await api.build(spend)
      signed = {
        envelope: built.envelope,
        credential: await passkey.sign(built.payload, session.credentialId),
      }
    }
    onSending?.()
    try {
      return await api.submit(signed.envelope, signed.credential, raceId)
    } catch (e) {
      const kind = e instanceof Problem ? e.kind : 'unknown'
      if (kind === 'offline' || kind === 'backend-down' || kind === 'unsure') {
        unsure = true
        throw new Problem('unsure', { cause: e })
      }
      if (kind !== 'refused') throw e
      // Only a new payment can work now.
      signed = undefined
      if (!unsure) throw e
      // It may be refused because the first try did go through.
      unsure = false
      throw new Problem('refused', {
        cause: e,
        message:
          'This payment was already sent, or it ran out of time. Check your balance before you send it again.',
      })
    }
  }
}
