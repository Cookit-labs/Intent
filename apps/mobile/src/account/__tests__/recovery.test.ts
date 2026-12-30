import { describe, expect, it, vi } from 'vitest'

import type { Api } from '../api'
import { Problem } from '../errors'
import { createFlow, type PasskeyDevice } from '../flow'
import { isEmail, RECOVERY_WAIT_MS, waitLeft } from '../recovery'
import type { Session } from '../types'

import { memoryStore } from './memory-store'

const HOUR = 60 * 60 * 1000
const EMAIL = { kind: 'email', label: 'a***@example.com' } as const
const SESSION: Session = { accessToken: 'a', refreshToken: 'r', credentialId: 'main' }
const assertion = (id: string) => ({
  id,
  response: { authenticatorData: 'd', clientDataJSON: 'c', signature: 's' },
})

function setup(session?: Session) {
  const api = {
    challenge: vi.fn<Api['challenge']>(() => Promise.resolve('challenge')),
    verify: vi.fn<Api['verify']>(() => Promise.resolve({ accessToken: 'a', refreshToken: 'r' })),
    me: vi.fn<Api['me']>(() => Promise.resolve({ accounts: [], recoveryKeys: [EMAIL] })),
    sendRecoveryCode: vi.fn<Api['sendRecoveryCode']>(() => Promise.resolve('code-1')),
    buildRecovery: vi.fn<Api['buildRecovery']>(() =>
      Promise.resolve({ envelope: 'envelope', payload: 'payload' })
    ),
    submit: vi.fn<Api['submit']>(() => Promise.resolve()),
  }
  const passkey = {
    ensureReady: () => Promise.resolve(),
    sign: vi.fn<PasskeyDevice['sign']>((_payload, id) => Promise.resolve(assertion(id ?? 'main'))),
  }
  const store = memoryStore(session)
  const flow = createFlow({
    api: api as unknown as Api,
    passkey: passkey as unknown as PasskeyDevice,
    store,
  })
  return { api, passkey, store, flow }
}

describe('recovery email', () => {
  it('is added with the code, and approved with the passkey', async () => {
    const { api, passkey, store, flow } = setup(SESSION)
    const codeId = await flow.sendRecoveryCode('ada@example.com')
    await flow.addRecoveryEmail({ codeId, code: '123456' })
    expect(api.sendRecoveryCode).toHaveBeenCalledWith('ada@example.com')
    expect(api.buildRecovery).toHaveBeenCalledWith({
      action: 'add_signer',
      role: 'recovery',
      email: { codeId: 'code-1', code: '123456' },
    })
    expect(passkey.sign).toHaveBeenCalledWith('payload', 'main')
    expect(api.submit).toHaveBeenCalledWith('envelope', assertion('main'))
    expect(store.current()).toMatchObject({ recoveryAdded: true, recoveryKeys: [EMAIL] })
  })

  it('does not spend the code twice when the passkey was closed', async () => {
    const { api, passkey, flow } = setup(SESSION)
    passkey.sign.mockRejectedValueOnce(new Problem('cancelled'))
    const proof = { codeId: 'code-1', code: '123456' }
    await expect(flow.addRecoveryEmail(proof)).rejects.toMatchObject({ kind: 'cancelled' })
    await flow.addRecoveryEmail(proof)
    expect(api.buildRecovery).toHaveBeenCalledTimes(1)
  })

  it('checks the code again after a wrong one', async () => {
    const { api, flow } = setup(SESSION)
    api.buildRecovery.mockRejectedValueOnce(new Problem('wrong-code'))
    await expect(flow.addRecoveryEmail({ codeId: 'code-1', code: '000000' })).rejects.toMatchObject(
      { kind: 'wrong-code' }
    )
    await flow.addRecoveryEmail({ codeId: 'code-1', code: '123456' })
    expect(api.buildRecovery).toHaveBeenCalledTimes(2)
  })
})

describe('a lost phone', () => {
  it('is found with the passkey, and says which recovery keys it has', async () => {
    const { flow } = setup()
    expect(await flow.findAccount()).toMatchObject({ credentialId: 'main', recoveryKeys: [EMAIL] })
  })

  it('is replaced with the passkey and the emailed code', async () => {
    const { api, flow } = setup()
    await flow.findAccount()
    const recovery = { readyAt: 5, here: true }
    api.me.mockResolvedValueOnce({ accounts: [], recoveryKeys: [EMAIL], recovery })
    const proof = { codeId: 'code-1', code: '123456' }
    expect(await flow.startRecovery(proof)).toMatchObject({ recovery })
    expect(api.buildRecovery).toHaveBeenCalledWith({
      action: 'start_recovery',
      replaces: 'phone',
      email: proof,
    })
  })

  it('is replaced with the passkey and another device', async () => {
    const { api, passkey, flow } = setup(SESSION)
    await flow.startRecovery({ deviceId: 'laptop' })
    expect(passkey.sign.mock.calls).toEqual([
      ['challenge', 'laptop'],
      ['payload', 'main'],
    ])
    expect(api.buildRecovery).toHaveBeenCalledWith({
      action: 'start_recovery',
      replaces: 'phone',
      credential: assertion('laptop'),
    })
  })

  it.each([
    ['cancelRecovery', 'cancel_recovery'],
    ['finishRecovery', 'finish_recovery'],
  ] as const)('%s clears it once the backend has', async (step, action) => {
    const { api, store, flow } = setup({ ...SESSION, recovery: { readyAt: 1, here: true } })
    await flow[step]()
    expect(api.buildRecovery).toHaveBeenCalledWith({ action })
    expect(store.current()?.recovery).toBeNull()
  })
})

describe('the wait', () => {
  it('is two days', () => expect(RECOVERY_WAIT_MS).toBe(48 * HOUR))

  it.each([
    [48 * HOUR, '48 hours'],
    [46.2 * HOUR, '47 hours'],
    [HOUR, '1 hour'],
    [30 * 60 * 1000, '30 minutes'],
    [1000, '1 minute'],
    [0, undefined],
    [-HOUR, undefined],
  ])('with %d ms to go is %s', (ms, text) => expect(waitLeft(1000 + ms, 1000)).toBe(text))
})

describe('an email address', () => {
  it.each(['ada@example.com', ' ada+x@mail.example.co '])('takes %s', (text) =>
    expect(isEmail(text)).toBe(true)
  )
  it.each(['', 'ada', 'ada@', 'ada@example', 'a b@example.com', 'a@@example.com'])(
    'refuses "%s"',
    (text) => expect(isEmail(text)).toBe(false)
  )
})
