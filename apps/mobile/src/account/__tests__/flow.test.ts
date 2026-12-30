import { describe, expect, it, vi } from 'vitest'

import type { Api } from '../api'
import { passkeyProblem, Problem } from '../errors'
import {
  createFlow,
  isAmountLeft,
  REMIND_AFTER_MS,
  shouldAskRecovery,
  type PasskeyDevice,
} from '../flow'
import type { Session } from '../types'

import { memoryStore } from './memory-store'

const NOW = 1_800_000_000_000
const SESSION: Session = { accessToken: 'a', refreshToken: 'r', credentialId: 'main' }

const registration = (id: string) => ({
  id,
  rawId: id,
  response: { clientDataJSON: 'c', attestationObject: 'a' },
})
const assertion = (id: string) => ({
  id,
  response: { authenticatorData: 'd', clientDataJSON: 'c', signature: 's' },
})

function setup(session?: Session) {
  let challenges = 0
  const api = {
    challenge: vi.fn<Api['challenge']>(() => Promise.resolve(`challenge-${(challenges += 1)}`)),
    register: vi.fn<Api['register']>(() => Promise.resolve()),
    verify: vi.fn<Api['verify']>(() => Promise.resolve({ accessToken: 'a', refreshToken: 'r' })),
    revoke: vi.fn<Api['revoke']>(() => Promise.resolve()),
    me: vi.fn<Api['me']>(() => Promise.resolve({ accounts: [], balanceUsd: '0' })),
    buildAddRecovery: vi.fn<Api['buildAddRecovery']>(() =>
      Promise.resolve({ envelope: 'envelope', payload: 'payload' })
    ),
    sendRecoveryCode: vi.fn<Api['sendRecoveryCode']>(() => Promise.resolve('code')),
    buildRecovery: vi.fn<Api['buildRecovery']>(() => Promise.resolve(undefined)),
    submit: vi.fn<Api['submit']>(() => Promise.resolve()),
    deleteAccount: vi.fn<Api['deleteAccount']>(() => Promise.resolve()),
  }
  const passkey = {
    ensureReady: vi.fn<PasskeyDevice['ensureReady']>(() => Promise.resolve()),
    createMain: vi.fn<PasskeyDevice['createMain']>(() => Promise.resolve(registration('main'))),
    createRecovery: vi.fn<PasskeyDevice['createRecovery']>(() =>
      Promise.resolve(registration('second'))
    ),
    sign: vi.fn<PasskeyDevice['sign']>((_challenge, id) =>
      Promise.resolve(assertion(id ?? 'main'))
    ),
  }
  const store = memoryStore(session)
  return { api, passkey, store, flow: createFlow({ api, passkey, store, now: () => NOW }) }
}

describe('delete account', () => {
  it("signs a fresh challenge with this account's passkey, then signs out", async () => {
    const { api, passkey, store, flow } = setup(SESSION)
    await flow.deleteAccount()
    expect(passkey.sign).toHaveBeenCalledWith('challenge-1', 'main')
    expect(api.deleteAccount).toHaveBeenCalledWith(assertion('main'), '0')
    expect(store.current()).toBeUndefined()
  })

  it.each([['0.01'], ['1284.5'], [undefined], ['?']])(
    'deletes nothing holding %s that the person has not agreed to leave',
    async (balanceUsd) => {
      const { api, passkey, store, flow } = setup({ ...SESSION, balanceUsd: '0.00' })
      api.me.mockResolvedValueOnce({
        accounts: [],
        ...(balanceUsd === undefined ? {} : { balanceUsd }),
      })
      await expect(flow.deleteAccount()).rejects.toMatchObject({ kind: 'refused' })
      expect(passkey.sign).not.toHaveBeenCalled()
      expect(api.deleteAccount).not.toHaveBeenCalled()
      expect(store.current()).toBeDefined()
    }
  )

  it('tells the backend how much the person agreed to leave', async () => {
    const { api, flow } = setup(SESSION)
    api.me.mockResolvedValueOnce({ accounts: [], balanceUsd: '1284.5' })
    await flow.deleteAccount('1284.5')
    expect(api.deleteAccount).toHaveBeenCalledWith(assertion('main'), '1284.5')
  })

  it('stops when more has arrived since they agreed', async () => {
    const { api, flow } = setup(SESSION)
    api.me.mockResolvedValueOnce({ accounts: [], balanceUsd: '1300' })
    await expect(flow.deleteAccount('1284.5')).rejects.toMatchObject({ kind: 'refused' })
  })

  it.each([
    ['1284.50', true],
    ['$1,284.50', true],
    [' 1284.5 ', true],
    ['1284', false],
    ['4', false],
    ['', false],
  ])('takes "%s" for $1,284.50: %s', (typed, right) =>
    expect(isAmountLeft(typed, '1284.509')).toBe(right)
  )

  it('deletes nothing when the passkey prompt is closed', async () => {
    const { api, passkey, store, flow } = setup(SESSION)
    passkey.sign.mockRejectedValueOnce(new Problem('cancelled'))
    await expect(flow.deleteAccount()).rejects.toMatchObject({ kind: 'cancelled' })
    expect(api.deleteAccount).not.toHaveBeenCalled()
    expect(store.current()).toEqual(SESSION)
  })

  it('stays signed in when the backend did not delete it', async () => {
    const { api, store, flow } = setup(SESSION)
    api.deleteAccount.mockRejectedValueOnce(new Problem('backend-down'))
    await expect(flow.deleteAccount()).rejects.toMatchObject({ kind: 'backend-down' })
    expect(store.current()).toEqual(SESSION)
  })
})

describe('create account', () => {
  it('makes a passkey, registers it, signs in with that one and shows nothing in it', async () => {
    const { api, passkey, store, flow } = setup()
    await flow.createAccount()
    expect(api.register).toHaveBeenCalledWith(registration('main'))
    // A challenge is single use, so signing in takes a second one.
    expect(passkey.createMain).toHaveBeenCalledWith('challenge-1')
    expect(passkey.sign).toHaveBeenCalledWith('challenge-2', 'main')
    expect(store.current()).toEqual({ ...SESSION, balanceUsd: '0.00' })
  })

  it('does nothing without a screen lock', async () => {
    const { api, passkey, flow } = setup()
    passkey.ensureReady.mockRejectedValueOnce(new Problem('no-screen-lock'))
    await expect(flow.createAccount()).rejects.toMatchObject({ kind: 'no-screen-lock' })
    expect(api.challenge).not.toHaveBeenCalled()
  })

  it('reuses the passkey when registering failed on the network', async () => {
    const { api, passkey, flow } = setup()
    api.register.mockRejectedValueOnce(new Problem('offline'))
    await expect(flow.createAccount()).rejects.toMatchObject({ kind: 'offline' })
    await flow.createAccount()
    expect(passkey.createMain).toHaveBeenCalledTimes(1)
    expect(api.register).toHaveBeenCalledTimes(2)
  })

  it('makes a new passkey when the backend refused the first', async () => {
    const { api, passkey, flow } = setup()
    api.register.mockRejectedValueOnce(new Problem('rejected'))
    await expect(flow.createAccount()).rejects.toMatchObject({ kind: 'rejected' })
    await flow.createAccount()
    expect(passkey.createMain).toHaveBeenCalledTimes(2)
  })

  it('only signs in again when just the second prompt was closed', async () => {
    const { api, passkey, store, flow } = setup()
    passkey.sign.mockRejectedValueOnce(new Problem('cancelled'))
    await expect(flow.createAccount()).rejects.toMatchObject({ kind: 'cancelled' })
    expect(store.current()).toBeUndefined()
    await flow.createAccount()
    expect(passkey.createMain).toHaveBeenCalledTimes(1)
    expect(api.register).toHaveBeenCalledTimes(1)
    expect(store.current()?.credentialId).toBe('main')
  })
})

describe('sign in', () => {
  it('lets the phone offer any synced passkey, and claims no balance yet', async () => {
    const { passkey, store, flow } = setup()
    await flow.signIn()
    expect(passkey.sign).toHaveBeenCalledWith('challenge-1', undefined)
    expect(store.current()).toEqual(SESSION)
  })

  it('signs out on the phone even with no network', async () => {
    const { api, store, flow } = setup(SESSION)
    api.revoke.mockRejectedValueOnce(new Problem('offline'))
    await flow.signOut()
    expect(store.current()).toBeUndefined()
    expect(api.revoke).toHaveBeenCalledWith('r')
  })
})

describe('recovery', () => {
  const funded: Session = { ...SESSION, balanceUsd: '5' }

  it('asks after the first deposit, not before', () => {
    expect(shouldAskRecovery(SESSION, NOW)).toBe(false)
    expect(shouldAskRecovery({ ...SESSION, balanceUsd: '0.00' }, NOW)).toBe(false)
    expect(shouldAskRecovery(funded, NOW)).toBe(true)
    expect(shouldAskRecovery({ ...funded, recoveryAdded: true }, NOW)).toBe(false)
  })

  it('asks again a week after "not now"', async () => {
    const { flow } = setup(funded)
    const later = await flow.remindLater()
    expect(shouldAskRecovery(later, NOW + REMIND_AFTER_MS - 1)).toBe(false)
    expect(shouldAskRecovery(later, NOW + REMIND_AFTER_MS)).toBe(true)
  })

  it('takes the balance and the device count from the backend', async () => {
    const { api, flow } = setup(SESSION)
    api.me.mockResolvedValueOnce({ accounts: [], balanceUsd: '12.5', recoveryDevices: 1 })
    expect(await flow.refreshAccount()).toMatchObject({ balanceUsd: '12.5', recoveryAdded: true })
  })

  it('keeps what is held, coin by coin, while a later answer leaves it out', async () => {
    const { api, flow } = setup(SESSION)
    const coins = [{ code: 'XLM', amount: '1000', usd: '110.00' }]
    api.me.mockResolvedValueOnce({ accounts: [], balanceUsd: '110.00', coins })
    expect(await flow.refreshAccount()).toMatchObject({ coins })
    api.me.mockResolvedValueOnce({ accounts: [] })
    expect(await flow.refreshAccount()).toMatchObject({ coins })
  })

  it('makes the passkey elsewhere, and approves it with the main one', async () => {
    const { api, passkey, store, flow } = setup(funded)
    await flow.addRecovery()
    expect(passkey.createRecovery).toHaveBeenCalledWith('challenge-1', ['main'])
    expect(api.buildAddRecovery).toHaveBeenCalledWith(registration('second'))
    expect(passkey.sign).toHaveBeenCalledWith('payload', 'main')
    expect(api.submit).toHaveBeenCalledWith('envelope', assertion('main'))
    expect(store.current()?.recoveryAdded).toBe(true)
  })

  it('does not ask for the second device twice when the approval was closed', async () => {
    const { passkey, store, flow } = setup(funded)
    passkey.sign.mockRejectedValueOnce(new Problem('cancelled'))
    await expect(flow.addRecovery()).rejects.toMatchObject({ kind: 'cancelled' })
    expect(store.current()?.recoveryAdded).toBeUndefined()
    await flow.addRecovery()
    expect(passkey.createRecovery).toHaveBeenCalledTimes(1)
  })
})

describe('passkey errors', () => {
  it.each([
    ['UserCancelled', 'cancelled'],
    ['TimedOut', 'cancelled'],
    ['NoCredentials', 'no-passkey'],
    ['NoCreateOption', 'no-provider'],
    ['CredentialAlreadyExists', 'same-device'],
    ['NotSupported', 'unsupported'],
    ['BadConfiguration', 'unknown'],
  ])('reads %s as %s', (error, kind) => {
    expect(passkeyProblem({ error, message: 'whatever' }).kind).toBe(kind)
  })
})
