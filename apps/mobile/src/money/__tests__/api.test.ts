import { describe, expect, it } from 'vitest'

import { memoryStore } from '../../account/__tests__/memory-store'
import { reasonIn } from '../../account/answers'
import { createApi } from '../../account/api'
import { createMoneyApi, type MoneyApi, type Quote } from '../api'

const QUOTE: Quote = {
  source: 'horizon',
  from: { code: 'XLM' },
  to: { code: 'USDC' },
  sendAmount: '500000000',
  destAmount: '60000000',
}
const SIGNED = {
  id: 'main',
  response: { authenticatorData: 'd', clientDataJSON: 'c', signature: 's' },
}

function setup(answer: () => Response, signedIn = true) {
  const calls: { path: string; headers: Headers; body: unknown }[] = []
  const send = ((url: string, init: RequestInit) => {
    calls.push({
      path: url.replace('https://api', ''),
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    })
    return Promise.resolve(answer())
  }) as unknown as typeof fetch
  const store = memoryStore(
    signedIn ? { accessToken: 'a1', refreshToken: 'r1', credentialId: 'main' } : undefined
  )
  const { call } = createApi({ baseUrl: 'https://api', store, fetch: send, network: 'testnet' })
  return { api: createMoneyApi(call), calls }
}

const EVERY: [keyof MoneyApi, (api: MoneyApi) => Promise<unknown>][] = [
  ['build', (api) => api.build({ action: 'offramp', orderId: 'o' })],
  ['submit', (api) => api.submit('e', SIGNED)],
  ['resolve', (api) => api.resolve('deon.xlm', 'USDC')],
  ['quote', (api) => api.quote('XLM', 'USDC', '5')],
  ['assets', (api) => api.assets()],
  ['banks', (api) => api.banks()],
  ['rate', (api) => api.rate()],
  ['accountName', (api) => api.accountName('044', '0123456789')],
  [
    'createOrder',
    (api) =>
      api.createOrder({
        account: 'C',
        amountUsdc: 5,
        bankCode: '044',
        accountNumber: '0123456789',
        idempotencyKey: 'k',
      }),
  ],
  ['order', (api) => api.order('o')],
  ['orders', (api) => api.orders()],
  ['races', (api) => api.races('C')],
  ['transfers', (api) => api.transfers()],
  ['read', (api) => api.read({})],
  ['compete', (api) => api.compete({}, new AbortController().signal)],
]

describe('money api', () => {
  it('covers every route in the tests below', () => {
    expect(EVERY.map(([name]) => name).sort()).toEqual(
      Object.keys(setup(() => Response.json({})).api).sort()
    )
  })

  it.each(EVERY)('sends the token and the network with %s', async (_name, use) => {
    const { api, calls } = setup(() => Response.json({}))
    await use(api).catch(() => undefined)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.headers.get('authorization')).toBe('Bearer a1')
    expect(calls[0]?.headers.get('x-intent-network')).toBe('testnet')
  })

  it.each(EVERY)('never calls %s signed out', async (_name, use) => {
    const { api, calls } = setup(() => Response.json({}), false)
    await expect(use(api)).rejects.toMatchObject({ kind: 'signed-out' })
    expect(calls).toHaveLength(0)
  })

  it('returns the whole quote, so nothing the builder needs is lost', async () => {
    const best = { ...QUOTE, poolIndex: 'ab', path: [] }
    const { api } = setup(() => Response.json({ best, quotes: [best] }))
    await expect(api.quote('XLM', 'USDC', '50')).resolves.toEqual(best)
  })

  it('says there is no route in words', async () => {
    const { api } = setup(() => Response.json({ error: 'no_route' }))
    await expect(api.quote('XLM', 'USDC', '50')).rejects.toMatchObject({
      kind: 'refused',
      message: expect.stringContaining('Nobody is trading XLM') as string,
    })
  })

  it("shows the backend's own reason, but never a bare code or the words cash out", () => {
    expect(reasonIn({ error: 'over_limit', message: 'That is over the limit.' })).toBe(
      'That is over the limit.'
    )
    expect(reasonIn({ error: 'could not build it' })).toBe('Could not build it.')
    expect(reasonIn({ error: 'deon.xlm is not registered' })).toBe('deon.xlm is not registered.')
    expect(reasonIn({ message: 'Connect your wallet to cash out.' })).toBe(
      'Connect your wallet to off-ramp.'
    )
    expect(reasonIn({ error: 'invalid_body' })).toBeUndefined()
    expect(reasonIn(undefined)).toBeUndefined()
  })

  it('treats a missing route as the backend being down', async () => {
    const { api } = setup(() => new Response('<html>', { status: 404 }))
    await expect(api.banks()).rejects.toMatchObject({ kind: 'backend-down' })
  })

  it.each([
    ['unconfirmed', 'unsure'],
    ['network_error', 'unsure'],
    ['rejected', 'refused'],
  ])('reads a submit that ended %s as %s', async (reason, kind) => {
    const { api } = setup(() => Response.json({ ok: false, reason }))
    await expect(api.submit('e', SIGNED)).rejects.toMatchObject({ kind })
  })

  it('reads a failed submit that came back as a 200, and credits the race', async () => {
    const { api, calls } = setup(() => Response.json({ ok: false, message: 'The price moved.' }))
    await expect(api.submit('e', SIGNED, 'race-1')).rejects.toMatchObject({
      kind: 'refused',
      message: 'The price moved.',
    })
    expect(calls[0]?.headers.get('x-intent-race')).toBe('race-1')
  })
})
