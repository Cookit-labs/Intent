import { dollars } from '../money/amount'

import type { Api } from './api'
import { Problem } from './errors'
import type { EmailProof, KeyChange, RecoveryProof } from './recovery'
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

/** Leaving more than this behind takes typing the amount, in dollars. */
export const LEAVE_EASILY_USD = 4

/** Whether what was typed is the balance as the app shows it, to the cent. */
export function isAmountLeft(typed: string, balanceUsd: string): boolean {
  const text = typed.replace(/[$,\s]/g, '')
  return /^\d+(\.\d{1,2})?$/.test(text) && dollars(text) === dollars(balanceUsd)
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
  sendRecoveryCode: (email?: string) => Promise<string>
  addRecoveryEmail: (proof: EmailProof) => Promise<Session>
  /** Finds the account of a lost phone with the main passkey, and reads its recovery keys. */
  findAccount: () => Promise<Session>
  /** Asks for this phone to take the lost one's place. It can look but not pay until the wait ends. */
  startRecovery: (proof: RecoveryProof) => Promise<Session>
  cancelRecovery: () => Promise<Session>
  finishRecovery: () => Promise<Session>
  remindLater: () => Promise<Session>
  signOut: () => Promise<void>
  /**
   * Closes the account for good. Asks for the passkey, and signs out once the backend agrees.
   * `leavingUsd` is what the person agreed to leave in it. With more than that, nothing is deleted.
   */
  deleteAccount: (leavingUsd?: string) => Promise<void>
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
  // A change to the keys that is ready to approve. A code works once, so "Try again" after closing
  // the passkey must not ask for it to be checked again.
  let change: { name: string; built: Awaited<ReturnType<Api['buildRecovery']>> } | undefined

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

  async function refresh(): Promise<Session> {
    const summary: AccountSummary = await api.me()
    const address = summary.accounts.find(({ chain }) => chain === 'stellar')?.address
    return patch({
      addresses: Object.fromEntries(summary.accounts.map(({ chain, address: on }) => [chain, on])),
      recovery: summary.recovery ?? null,
      ...(address === undefined ? {} : { address }),
      ...(summary.balanceUsd === undefined ? {} : { balanceUsd: summary.balanceUsd }),
      ...(summary.coins === undefined ? {} : { coins: summary.coins }),
      ...(summary.recoveryDevices === undefined
        ? {}
        : { recoveryAdded: summary.recoveryDevices > 0 }),
      ...(summary.recoveryKeys === undefined
        ? {}
        : {
            recoveryKeys: summary.recoveryKeys,
            recoveryAdded: summary.recoveryKeys.length > 0,
          }),
    })
  }

  /** Has the main passkey approve a change to the account's keys, then reads the account again. */
  async function approve(name: string, prepare: () => Promise<KeyChange>): Promise<Session> {
    await passkey.ensureReady()
    const session = await store.load()
    if (session === undefined) throw new Problem('signed-out')
    if (change?.name !== name) {
      change = { name, built: await api.buildRecovery(await prepare()) }
    }
    const { built } = change
    if (built !== undefined) {
      const signed = await passkey.sign(built.payload, session.credentialId)
      try {
        await api.submit(built.envelope, signed)
      } catch (e) {
        if (e instanceof Problem && (e.kind === 'rejected' || e.kind === 'refused')) {
          change = undefined
        }
        throw e
      }
    }
    change = undefined
    return refresh()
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

    refreshAccount: refresh,

    sendRecoveryCode: (email) => api.sendRecoveryCode(email),

    addRecoveryEmail: (proof) =>
      approve(`add:${proof.codeId}:${proof.code}`, () =>
        Promise.resolve({ action: 'add_signer', role: 'recovery', email: proof })
      ),

    async findAccount(): Promise<Session> {
      await passkey.ensureReady()
      await open()
      return refresh()
    },

    startRecovery: (proof) =>
      'deviceId' in proof
        ? approve(`start:${proof.deviceId}`, async () => ({
            action: 'start_recovery',
            replaces: 'phone',
            credential: await passkey.sign(await api.challenge(), proof.deviceId),
          }))
        : approve(`start:${proof.codeId}:${proof.code}`, () =>
            Promise.resolve({ action: 'start_recovery', replaces: 'phone', email: proof })
          ),

    cancelRecovery: () => approve('cancel', () => Promise.resolve({ action: 'cancel_recovery' })),

    finishRecovery: () => approve('finish', () => Promise.resolve({ action: 'finish_recovery' })),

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

    async deleteAccount(leavingUsd = '0'): Promise<void> {
      await passkey.ensureReady()
      const session = await store.load()
      if (session === undefined) throw new Problem('signed-out')
      // Read now, not from the phone: money may have arrived since they agreed to leave it.
      const { balanceUsd } = await api.me()
      if (balanceUsd === undefined) {
        throw new Problem('refused', {
          message: "We couldn't check your balance, so nothing was deleted. Please try again.",
        })
      }
      if (!(Number(balanceUsd) <= Number(leavingUsd))) {
        throw new Problem('refused', {
          message: 'Your balance has changed, so nothing was deleted. Check it and try again.',
        })
      }
      const signed = await passkey.sign(await api.challenge(), session.credentialId)
      await api.deleteAccount(signed, leavingUsd)
      main = undefined
      recovery = undefined
      change = undefined
      await store.clear()
    },

    async signOut(): Promise<void> {
      const session = await store.load()
      main = undefined
      recovery = undefined
      change = undefined
      await store.clear()
      // Signing out works with no network; the token then simply runs out.
      if (session !== undefined) await api.revoke(session.refreshToken).catch(() => undefined)
    },
  }
}
