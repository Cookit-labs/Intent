import { describe, expect, it, vi } from 'vitest'

import { memoryStore } from '../../account/__tests__/memory-store'
import { createApi } from '../../account/api'
import { createFlow } from '../../account/flow'
import { createMoneyApi } from '../../money/api'
import { sampleAssertion, sampleFetch, sampleRegistration, type Sample } from '../account'

function setup(sample: Sample) {
  const store = memoryStore()
  const baseUrl = 'https://example.test/api'
  const api = createApi({ baseUrl, store, fetch: sampleFetch(baseUrl, () => sample) })
  const passkey = {
    ensureReady: () => Promise.resolve(),
    createMain: () => Promise.resolve(sampleRegistration('main')),
    createRecovery: () => Promise.resolve(sampleRegistration('second')),
    sign: () => Promise.resolve(sampleAssertion('main')),
  }
  return { flow: createFlow({ api, passkey, store }), money: createMoneyApi(api.call) }
}

describe('sample account', () => {
  it('goes from sign-up to a home with nothing in it', async () => {
    const { flow, money } = setup('new')
    await flow.createAccount()
    expect(await flow.refreshAccount()).toMatchObject({ balanceUsd: '0.00', recoveryAdded: false })
    expect(await money.orders()).toEqual([])
  })

  it('holds money and activity, and can add a recovery device', async () => {
    const { flow, money } = setup('funded')
    await flow.createAccount()
    expect(await flow.refreshAccount()).toMatchObject({ balanceUsd: '1284.5' })
    expect(await money.orders()).toHaveLength(1)
    expect(await money.races('a')).toHaveLength(1)
    expect(await money.assets()).toEqual(['XLM'])
    expect(await flow.addRecovery()).toMatchObject({ recoveryAdded: true })
  })

  it('plays out a transfer, and takes it off the balance', async () => {
    const network = vi.spyOn(globalThis, 'fetch')
    const { flow, money } = setup('funded')
    await flow.createAccount()
    const { envelope } = await money.build({
      action: 'transfer',
      asset: 'USDC',
      amount: '84',
      to: 'ada.xlm',
    })
    await money.submit(envelope, sampleAssertion('main'))
    expect(await flow.refreshAccount()).toMatchObject({ balanceUsd: '1200.5' })
    expect(network).not.toHaveBeenCalled()
  })

  it('refuses every other payment and never touches the network', async () => {
    const network = vi.spyOn(globalThis, 'fetch')
    const { flow, money } = setup('new')
    await flow.createAccount()
    await expect(
      money.build({ action: 'transfer', asset: 'USDC', amount: '1', to: 'ada.xlm' })
    ).rejects.toMatchObject({ kind: 'refused' })
    await expect(money.submit('envelope', sampleAssertion('main'))).rejects.toMatchObject({
      kind: 'refused',
    })
    const funded = setup('funded')
    await funded.flow.createAccount()
    const quote = await funded.money.quote('USDC', 'XLM', '1')
    expect(quote.source).toBe('Sample only')
    await expect(
      funded.money.build({ action: 'swap', quote, slippageBps: 50 })
    ).rejects.toMatchObject({
      kind: 'refused',
    })
    expect(network).not.toHaveBeenCalled()
  })
})
