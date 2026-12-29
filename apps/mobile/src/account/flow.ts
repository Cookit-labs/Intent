import type { Api } from './api'
import { Problem } from './errors'
import type { AccountSummary, Assertion, Registration, Session, SessionStore } from './types'

export interface PasskeyDevice {
  /** Throws a `Problem` when this phone can't make or use a passkey at all. */
  ensureReady(): Promise<void>
  /** Creates this phone's main passkey. */
  createMain(challenge: string): Promise<Registration>
  /** Creates a passkey on another device, never where one of `exclude` already is. */
  createRecovery(challenge: string, exclude: string[]): Promise<Registration>
  sign(challenge: string, credentialId?: string): Promise<Assertion>
}

const DAY_MS = 24 * 60 * 60 * 1000
export const REMIND_AFTER_MS = 7 * DAY_MS

/** A decimal string of dollars above zero. */
export function isFunded(balanceUsd: string | undefined): boolean {
  return balanceUsd !== undefined && Number(balanceUsd) > 0
}

/** After the first deposit, and again a week after each "Not now", until a device is added. */
export function shouldAskRecovery(session: Session, now: number): boolean {
  return needsRecovery(session) && now >= (session.remindAt ?? 0)
}

export function needsRecovery(session: Session): boolean {
  return isFunded(session.balanceUsd) && session.recoveryAdded !== true
}

export interface Flow {
  createAccount: () => Promise<Session>
  signIn: () => Promise<Session>
  /** Reads the balance and the recovery devices again. */
  refreshAccount: () => Promise<Session>
  addRecovery: () => Promise<Session>
  remindLater: () => Promise<Session>
  signOut: () => Promise<void>
  /** Closes the account for good. Asks for the passkey, and signs out once the backend agrees. */
  deleteAccount: () => Promise<void>
}

export function createFlow({
  api,
  passkey,
  store,
  now = Date.now,
}: {
  api: Omit<Api, 'call'>
  passkey: PasskeyDevice
  store: SessionStore
  now?: () => number
}): Flow {
  // A passkey that was made but isn't set up yet. "Try again" carries on from here, so a dropped
  // connection doesn't leave a second Intent passkey in the person's keychain.
  let main: { credential: Registration; registered: boolean } | undefined
  let recovery: Registration | undefined

  async function open(credentialId?: string, start?: Partial<Session>): Promise<Session> {
    const assertion = await passkey.sign(await api.challenge(), credentialId)
    const tokens = await api.verify(assertion)
    const session: Session = {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      credentialId: assertion.id,
      ...start,
    }
    await store.save(session)
    return session
  }

  async function patch(change: Partial<Session>): Promise<Session> {
    const session = await store.load()
    if (session === undefined) throw new Problem('signed-out')
    const next = { ...session, ...change }
    await store.save(next)
    return next
  }

  return {
    async createAccount(): Promise<Session> {
      await passkey.ensureReady()
      main ??= {
        credential: await passkey.createMain(await api.challenge()),
        registered: false,
      }
      if (!main.registered) {
        try {
          await api.register(main.credential)
        } catch (e) {
          // The backend refused this one, for example because its challenge ran out. Only a new
          // passkey can work now.
          if (e instanceof Problem && e.kind === 'rejected') main = undefined
          throw e
        }
        main.registered = true
      }
      // Nothing is deployed until the first transaction, so a new account holds nothing.
      const session = await open(main.credential.id, { balanceUsd: '0.00' })
      main = undefined
      return session
    },

    async signIn(): Promise<Session> {
      await passkey.ensureReady()
      return open()
    },

    async refreshAccount(): Promise<Session> {
      const summary: AccountSummary = await api.me()
      const address = summary.accounts.find(({ chain }) => chain === 'stellar')?.address
      return patch({
        addresses: Object.fromEntries(
          summary.accounts.map(({ chain, address: on }) => [chain, on])
        ),
        ...(address === undefined ? {} : { address }),
        ...(summary.balanceUsd === undefined ? {} : { balanceUsd: summary.balanceUsd }),
        ...(summary.recoveryDevices === undefined
          ? {}
          : { recoveryAdded: summary.recoveryDevices > 0 }),
      })
    },

    async addRecovery(): Promise<Session> {
      await passkey.ensureReady()
      const session = await store.load()
      if (session === undefined) throw new Problem('signed-out')
      recovery ??= await passkey.createRecovery(await api.challenge(), [session.credentialId])
      try {
        const built = await api.buildAddRecovery(recovery)
        if (built !== undefined) {
          const signed = await passkey.sign(built.payload, session.credentialId)
          await api.submit(built.envelope, signed)
        }
      } catch (e) {
        if (e instanceof Problem && e.kind === 'rejected') recovery = undefined
        throw e
      }
      recovery = undefined
      return patch({ recoveryAdded: true })
    },

    remindLater(): Promise<Session> {
      return patch({ remindAt: now() + REMIND_AFTER_MS })
    },

    async deleteAccount(): Promise<void> {
      await passkey.ensureReady()
      const session = await store.load()
      if (session === undefined) throw new Problem('signed-out')
      await api.deleteAccount(await passkey.sign(await api.challenge(), session.credentialId))
      main = undefined
      recovery = undefined
      await store.clear()
    },

    async signOut(): Promise<void> {
      const session = await store.load()
      main = undefined
      recovery = undefined
      await store.clear()
      // Signing out works with no network; the token then simply runs out.
      if (session !== undefined) await api.revoke(session.refreshToken).catch(() => undefined)
    },
  }
}
