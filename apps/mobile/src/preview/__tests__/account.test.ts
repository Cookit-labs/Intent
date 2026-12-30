import { describe, expect, it, vi } from 'vitest'

import { memoryStore } from '../../account/__tests__/memory-store'
import { createApi } from '../../account/api'
import { createFlow } from '../../account/flow'
import { waitLeft } from '../../account/recovery'
import { createMoneyApi } from '../../money/api'
import { createSweepApi, gained, movable, settled, SMALL_USD, total } from '../../sweep/sweep'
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
  return {
    flow: createFlow({ api, passkey, store }),
    money: createMoneyApi(api.call),
    sweep: createSweepApi(api.call),
  }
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

  it('adds an email, loses the phone, waits, and gets back in', async () => {
    const { flow, money } = setup('funded')
    await flow.createAccount()
    const codeId = await flow.sendRecoveryCode('ada@example.com')
    await expect(flow.addRecoveryEmail({ codeId, code: '12' })).rejects.toMatchObject({
      kind: 'wrong-code',
    })
    expect(await flow.addRecoveryEmail({ codeId, code: '123456' })).toMatchObject({
      recoveryAdded: true,
      recoveryKeys: [{ kind: 'email', label: 'a***@example.com' }],
    })
    await flow.signOut()

    await flow.findAccount()
    const again = await flow.sendRecoveryCode()
    const waiting = await flow.startRecovery({ codeId: again, code: '123456' })
    expect(waiting.recovery?.here).toBe(true)
    expect(waitLeft(waiting.recovery?.readyAt ?? 0, Date.now())).toBe('48 hours')
    expect(await money.orders()).toHaveLength(1)
    expect((await flow.finishRecovery()).recovery).toBeNull()
  })

  it('turns small coins into XLM, once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { flow, money, sweep } = setup('funded')
      await flow.createAccount()
      const coins = await sweep.coins()
      expect(coins.every(({ usd }) => Number(usd) < SMALL_USD)).toBe(true)
      const chosen = movable(coins)
      expect(chosen.length).toBeLessThan(coins.length)
      const { envelope } = await money.build({
        action: 'sweep',
        coins: chosen.map(({ id, xlm }) => ({ id, leastXlm: xlm })),
      })
      const { sweepId = '' } = await money.submit(envelope, sampleAssertion('main'))
      expect(settled(await sweep.moves(sweepId))).toBe(false)
      vi.setSystemTime(Date.now() + 60_000)
      const moves = await sweep.moves(sweepId)
      expect(settled(moves)).toBe(true)
      expect(gained(moves)).toBe(total(chosen, new Set(chosen.map(({ id }) => id))).xlm)
      expect(movable(await sweep.coins())).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('can be deleted, and starts over after', async () => {
    const { flow, money } = setup('funded')
    await flow.createAccount()
    await expect(flow.deleteAccount()).rejects.toMatchObject({ kind: 'refused' })
    await flow.deleteAccount('1284.5')
    await expect(money.orders()).rejects.toMatchObject({ kind: 'signed-out' })
    await flow.createAccount()
    expect(await flow.refreshAccount()).toMatchObject({ balanceUsd: '1284.5' })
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
    expect((await money.transfers())[0]).toMatchObject({ direction: 'out', amount: '84' })
    expect(network).not.toHaveBeenCalled()
  })

  it('plays out a swap, and shows it in activity', async () => {
    const { flow, money } = setup('funded')
    await flow.createAccount()
    const quote = await money.quote('USDC', 'XLM', '84.5')
    const { envelope } = await money.build({ action: 'swap', quote, slippageBps: 50 })
    await money.submit(envelope, sampleAssertion('main'))
    const { coins = [] } = await flow.refreshAccount()
    expect(coins[0]).toMatchObject({ code: 'USDC', amount: '970' })
    expect(Number(coins[1]?.amount)).toBeGreaterThan(2700)
    expect((await money.races('a'))[0]).toMatchObject({ tokenIn: 'USDC', tokenOut: 'XLM' })
  })

  it('plays out an off-ramp, from the order to the naira landing', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { flow, money } = setup('funded')
    await flow.createAccount()
    const { code = '' } = (await money.banks())[0] ?? {}
    const order = await money.createOrder({
      account: 'a',
      amountUsdc: 100,
      bankCode: code,
      accountNumber: '0123456789',
      idempotencyKey: 'k',
    })
    expect(order).toMatchObject({
      status: 'waiting',
      amountNgn: '149600.00',
      accountMask: '••••6789',
    })
    // Not paid yet, so not in activity.
    expect(await money.orders()).toHaveLength(1)
    const { envelope } = await money.build({ action: 'offramp', orderId: order.id })
    await money.submit(envelope, sampleAssertion('main'))
    expect(await money.order(order.id)).toMatchObject({ status: 'processing' })
    vi.setSystemTime(Date.now() + 7000)
    expect(await money.order(order.id)).toMatchObject({ status: 'paid' })
    expect(await money.orders()).toHaveLength(2)
    expect(await flow.refreshAccount()).toMatchObject({ balanceUsd: '1184.5' })
    vi.useRealTimers()
  })

  it('refuses every payment while empty, and never touches the network', async () => {
    const network = vi.spyOn(globalThis, 'fetch')
    const { flow, money } = setup('new')
    await flow.createAccount()
    await expect(
      money.build({ action: 'transfer', asset: 'USDC', amount: '1', to: 'ada.xlm' })
    ).rejects.toMatchObject({ kind: 'refused' })
    await expect(money.submit('envelope', sampleAssertion('main'))).rejects.toMatchObject({
      kind: 'refused',
    })
    const quote = await money.quote('USDC', 'XLM', '1')
    expect(quote.source).toBe('Sample only')
    await expect(money.build({ action: 'swap', quote, slippageBps: 50 })).rejects.toMatchObject({
      kind: 'refused',
    })
    expect(network).not.toHaveBeenCalled()
  })
})
