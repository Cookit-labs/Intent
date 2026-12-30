import { describe, expect, it, vi } from 'vitest'

import { memoryStore } from '../../account/__tests__/memory-store'
import { Problem } from '../../account/errors'
import type { PasskeyDevice } from '../../account/flow'
import type { Session } from '../../account/types'
import { createSpend } from '../spend'

const SPEND = { action: 'transfer', asset: 'USDC', amount: '5', to: 'G' } as const

function setup(session: Partial<Session> = {}) {
  const build = vi.fn(() => Promise.resolve({ envelope: 'e', payload: 'p' }))
  const submit = vi.fn((..._sent: unknown[]) => Promise.resolve({ hash: 'h' }))
  const sign = vi.fn((_payload: string, _credential?: string) =>
    Promise.resolve({
      id: 'main',
      response: { authenticatorData: 'd', clientDataJSON: 'c', signature: 's' },
    })
  )
  const passkey = { ensureReady: () => Promise.resolve(), sign } as unknown as PasskeyDevice
  const store = memoryStore({
    accessToken: 'a',
    refreshToken: 'r',
    credentialId: 'main',
    ...session,
  })
  return {
    build,
    submit,
    sign,
    pay: createSpend({ api: { build, submit }, passkey, store }, SPEND),
  }
}

describe('spend', () => {
  it('is refused on a phone that is still waiting to take over the account', async () => {
    const { build, pay } = setup({ recovery: { readyAt: 5, here: true } })
    await expect(pay()).rejects.toMatchObject({ kind: 'refused' })
    expect(build).not.toHaveBeenCalled()
    await expect(setup({ recovery: { readyAt: 5, here: false } }).pay()).resolves.toBeDefined()
  })

  it('builds, signs exactly what was built with this phone, then submits', async () => {
    const { build, sign, submit, pay } = setup()
    await expect(pay()).resolves.toEqual({ hash: 'h' })
    expect(build).toHaveBeenCalledWith(SPEND)
    expect(sign).toHaveBeenCalledWith('p', 'main')
    expect(submit.mock.calls[0]?.[0]).toBe('e')
  })

  it('says it is sending only once the passkey is done', async () => {
    const { sign, submit, pay } = setup()
    const sending = vi.fn(() => {
      expect(sign).toHaveBeenCalledOnce()
      expect(submit).not.toHaveBeenCalled()
    })
    await pay(sending)
    expect(sending).toHaveBeenCalledOnce()

    sending.mockClear()
    const refused = setup()
    refused.sign.mockRejectedValueOnce(new Problem('cancelled'))
    await expect(refused.pay(sending)).rejects.toMatchObject({ kind: 'cancelled' })
    expect(sending).not.toHaveBeenCalled()
  })

  it.each(['offline', 'backend-down', 'unsure'] as const)(
    'sends the same signed payment again after %s, never a second one',
    async (kind) => {
      const { build, sign, submit, pay } = setup()
      submit.mockRejectedValueOnce(new Problem(kind))
      await expect(pay()).rejects.toMatchObject({ kind: 'unsure' })
      await expect(pay()).resolves.toEqual({ hash: 'h' })
      expect(build).toHaveBeenCalledOnce()
      expect(sign).toHaveBeenCalledOnce()
      expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0])
    }
  )

  it('builds a new payment after a refusal', async () => {
    const { build, submit, pay } = setup()
    submit.mockRejectedValueOnce(new Problem('refused', { message: 'The price moved.' }))
    await expect(pay()).rejects.toMatchObject({ message: 'The price moved.' })
    await pay()
    expect(build).toHaveBeenCalledTimes(2)
  })

  it("doesn't claim nothing was sent when a refusal follows a lost answer", async () => {
    const { submit, pay } = setup()
    submit
      .mockRejectedValueOnce(new Problem('offline'))
      .mockRejectedValueOnce(new Problem('refused'))
    await expect(pay()).rejects.toMatchObject({ kind: 'unsure' })
    await expect(pay()).rejects.toMatchObject({
      kind: 'refused',
      message: expect.stringContaining('Check your balance') as string,
    })
  })

  it('sends nothing when the passkey prompt is closed', async () => {
    const { sign, submit, pay } = setup()
    sign.mockRejectedValueOnce(new Problem('cancelled'))
    await expect(pay()).rejects.toMatchObject({ kind: 'cancelled' })
    expect(submit).not.toHaveBeenCalled()
  })
})
