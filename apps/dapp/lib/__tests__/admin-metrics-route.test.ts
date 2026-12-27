import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MetricsRepo } from '../server/admin-metrics'

const state = vi.hoisted(() => ({
  repo: undefined as unknown,
  calls: [] as { fn: string; scope: unknown; filter?: unknown }[],
  after: [] as (() => unknown)[],
}))

vi.mock('../server/admin-metrics', async (original) => ({
  ...(await original<typeof import('../server/admin-metrics')>()),
  getMetricsRepo: async () => state.repo,
}))
vi.mock('../server/report', () => ({ reportError: vi.fn() }))
vi.mock('next/server', async (original) => ({
  ...(await original<typeof import('next/server')>()),
  after: (task: () => unknown) => state.after.push(task),
}))
vi.mock('../server/backfill-values', () => ({ valuePastTransactions: async () => undefined }))
vi.mock('../linq/client', () => ({
  createLinqClient: () => ({
    configured: true,
    getRate: async () => ({ ok: true, value: { ngnPerUsd: 1400 } }),
  }),
}))

import { GET } from '../../app/api/admin/metrics/route'

const TOKEN = 'an-admin-token-of-length'

function repo(): MetricsRepo {
  const record =
    <T>(fn: string, value: T) =>
    async (scope: unknown, filter?: unknown): Promise<T> => {
      state.calls.push({ fn, scope, filter })
      return value
    }
  return {
    overview: record('overview', {
      transactions: 4,
      failed: 1,
      successRate: 0.8,
      volumeUsd: 10,
      lendUsd: 0,
      unvalued: 0,
      wallets: 3,
      newWallets: 1,
      sponsored: 2,
      intents: 5,
      reads: { understood: 1, unreadable: 0 },
    }),
    series: record('series', [
      { day: '2026-10-09', transactions: 4, failed: 1, volumeUsd: 10, wallets: 3 },
    ]),
    sponsorDays: record('sponsorDays', [{ day: '2026-10-09', feesXlm: 0.5, transactions: 3 }]),
    naira: record('naira', {
      orders: 0,
      paid: { count: 0, ngn: 0 },
      cashedOut: { count: 0, usd: 0, unvalued: 0 },
      byStatus: [],
      byCoin: [],
      attention: [],
    }),
    byKind: record('byKind', []),
    pairs: record('pairs', []),
    byChain: record('byChain', [
      {
        chain: 'sui',
        transactions: 3,
        failed: 0,
        successRate: 1,
        volumeUsd: 40,
        wallets: 2,
        unknown: 1,
        unvalued: 0,
        series: [{ day: '2026-10-09', value: 40 }],
      },
    ]),
    typesByChain: record('typesByChain', [
      { chain: 'sui', type: 'stake', transactions: 1, volumeUsd: 5 },
    ]),
    venues: record('venues', [{ chain: 'sui', venue: 'cetus', transactions: 2, volumeUsd: 35 }]),
    nairaByChain: record('nairaByChain', [{ chain: 'sui', orders: 1, ngn: 28000 }]),
    offRamps: record('offRamps', {
      byChain: [{ chain: 'sui', orders: 2, deposited: 1, paid: 1, paidUsd: 20, paidNgn: 28000 }],
      byProvider: [{ provider: 'linq', orders: 2, paid: 1, paidUsd: 20 }],
      attention: [
        {
          id: 'w1',
          chain: 'sui',
          provider: 'linq',
          status: 'processing',
          providerStatus: 'processing: in bank queue',
          amount: '20',
          currency: 'NGN',
          estimate: 28000,
          at: '2026-10-09T00:00:00.000Z',
          depositHash: 'SuiDigest1',
          institution: 'GTBank',
          accountTail: '6789',
        },
      ],
    }),
    wallets: record('wallets', []),
    transactions: async (scope, filter) => {
      state.calls.push({ fn: 'transactions', scope, filter })
      return {
        total: 60,
        rows: [
          {
            id: '1',
            chain: 'stellar',
            hash: 'ab'.repeat(32),
            account: 'G',
            kind: 'swap',
            action: null,
            venue: null,
            ok: true,
            failure: null,
            feeSponsored: false,
            at: '2026-10-09T00:00:00.000Z',
            assetIn: 'XLM',
            assetOut: 'USDC',
            amountIn: '1',
            volumeUsd: 0.2,
          },
          {
            id: '2',
            chain: 'stellar',
            hash: null,
            account: 'G',
            kind: 'swap',
            action: null,
            venue: null,
            ok: false,
            failure: 'x',
            feeSponsored: false,
            at: '2026-10-09T00:00:00.000Z',
            assetIn: null,
            assetOut: null,
            amountIn: null,
            volumeUsd: null,
          },
        ],
      }
    },
    agents: record('agents', {
      races: 0,
      answerRate: null,
      noAnswer: 0,
      unanimousRate: null,
      p50Ms: null,
      p95Ms: null,
      executed: { count: 0, usd: 0 },
      agents: [],
      failures: [],
    }),
    intents: record('intents', { byType: [], rules: [], reads: { understood: 0, unreadable: 0 } }),
    waitlist: async () => ({ pending: 1, accepted: 2, rejected: 3 }),
  }
}

function get(query: string, headers: Record<string, string> = { 'x-admin-token': TOKEN }): Request {
  return new Request(`http://localhost/api/admin/metrics?${query}`, { headers })
}

beforeEach(() => {
  state.repo = repo()
  state.calls = []
  state.after = []
  vi.stubEnv('ADMIN_TOKEN', TOKEN)
  vi.stubEnv('AUTH_SECRET', 'a'.repeat(40))
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('GET /api/admin/metrics', () => {
  it('refuses anyone who is not the admin, before reading anything', async () => {
    expect((await GET(get('view=overview', {}))).status).toBe(401)
    expect(
      (await GET(get('view=overview', { 'x-admin-token': 'nope-nope-nope-nope' }))).status
    ).toBe(401)
    expect(state.calls).toEqual([])
  })

  it('answers the overview for the network and range asked for', async () => {
    const res = await GET(get('view=overview&chain=stellar&network=testnet&range=7d'))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const body = await res.json()
    expect(body).toMatchObject({
      tracked: true,
      network: 'testnet',
      range: '7d',
      overview: { transactions: 4 },
      sponsorDays: [{ day: '2026-10-09', feesXlm: 0.5, transactions: 3 }],
    })
    expect(
      state.calls.every(
        (c) => JSON.stringify(c.scope) === '{"network":"testnet","chain":"stellar","range":"7d"}'
      )
    ).toBe(true)
  })

  it('defaults to every chain on mainnet over thirty days', async () => {
    await GET(get('view=overview'))
    expect(state.calls[0]?.scope).toEqual({ network: 'mainnet', chain: 'all', range: '30d' })
  })

  it('looks up past values after the overview, and only after the overview', async () => {
    await GET(get('view=overview'))
    expect(state.after).toHaveLength(1)
    await GET(get('view=transactions'))
    await GET(get('view=overview', {}))
    expect(state.after).toHaveLength(1)
  })

  it('reads one chain when asked for it', async () => {
    const body = await (await GET(get('view=overview&chain=solana'))).json()
    expect(body).toMatchObject({ tracked: true, chain: 'solana' })
    expect(state.calls[0]?.scope).toEqual({ network: 'mainnet', chain: 'solana', range: '30d' })
  })

  it('refuses testnet for any chain but stellar, which are mainnet only', async () => {
    expect((await GET(get('view=overview&network=testnet'))).status).toBe(400)
    expect((await GET(get('view=overview&chain=solana&network=testnet'))).status).toBe(400)
    expect(state.calls).toEqual([])
  })

  it('rejects a view, network or range it does not know', async () => {
    expect((await GET(get('view=secrets'))).status).toBe(400)
    expect((await GET(get('view=overview&network=devnet'))).status).toBe(400)
    expect((await GET(get('view=overview&range=1y'))).status).toBe(400)
    expect((await GET(get(''))).status).toBe(400)
  })

  it('says a chain is not recorded instead of showing an empty chart', async () => {
    const body = await (await GET(get('view=overview&chain=arc'))).json()
    expect(body).toEqual({ tracked: false, chain: 'arc' })
    expect(state.calls).toEqual([])
  })

  it('pages and filters the transactions and links each to the explorer', async () => {
    const res = await GET(
      get('view=transactions&network=mainnet&page=3&kind=swap&ok=false&sponsored=true')
    )
    const body = await res.json()
    expect(state.calls[0]?.filter).toEqual({
      kind: 'swap',
      ok: false,
      sponsored: true,
      limit: 25,
      offset: 50,
    })
    expect(body).toMatchObject({ total: 60, page: 3, pageSize: 25 })
    expect(body.rows[0].explorerUrl).toBe(
      `https://stellar.expert/explorer/public/tx/${'ab'.repeat(32)}`
    )
    expect(body.rows[1].explorerUrl).toBeNull()
  })

  it('ignores a kind it does not know rather than passing it to the database', async () => {
    await GET(get('view=transactions&kind=%27%3B%20drop%20table'))
    expect(state.calls[0]?.filter).toEqual({ limit: 25, offset: 0 })
  })

  it('links testnet transactions to the testnet explorer', async () => {
    const body = await (await GET(get('view=transactions&chain=stellar&network=testnet'))).json()
    expect(body.rows[0].explorerUrl).toContain('/explorer/testnet/tx/')
  })

  it('splits active wallets into new and returning', async () => {
    const body = await (await GET(get('view=wallets'))).json()
    expect(body).toMatchObject({ active: 3, fresh: 1, returning: 2 })
  })

  it('answers payouts with an explorer link on each unpaid payment', async () => {
    state.repo = {
      ...repo(),
      naira: async (scope: unknown) => {
        state.calls.push({ fn: 'naira', scope })
        return {
          orders: 2,
          paid: { count: 1, ngn: 2000 },
          cashedOut: { count: 1, usd: 2, unvalued: 0 },
          byStatus: [],
          byCoin: [],
          attention: [
            {
              id: 'ord-1',
              at: '2026-10-13T09:00:00.000Z',
              status: 'processing',
              coin: 'xlm',
              amount: '6.0000000',
              amountNgn: 2000,
              bankName: 'United Bank for Africa',
              accountTail: '7890',
              paymentHash: 'cd'.repeat(32),
            },
          ],
        }
      },
    } as MetricsRepo

    const res = await GET(get('view=payouts&network=mainnet&range=7d'))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(state.calls[0]).toMatchObject({
      fn: 'naira',
      scope: { network: 'mainnet', range: '7d' },
    })
    expect(body.naira.attention[0].explorerUrl).toBe(
      `https://stellar.expert/explorer/public/tx/${'cd'.repeat(32)}`
    )
    expect(JSON.stringify(body)).not.toMatch(/account_number|accountNumber/)
  })

  it('refuses the payouts view to anyone who is not the admin', async () => {
    expect((await GET(get('view=payouts', {}))).status).toBe(401)
    expect(state.calls).toEqual([])
  })

  it('answers the waitlist even for a chain that is not recorded', async () => {
    const body = await (await GET(get('view=waitlist&chain=arc'))).json()
    expect(body.waitlist).toEqual({ pending: 1, accepted: 2, rejected: 3 })
  })

  it('says so when there is no database, and when a query fails', async () => {
    state.repo = undefined
    expect((await GET(get('view=overview'))).status).toBe(503)

    state.repo = {
      ...repo(),
      overview: async () => {
        throw new Error('boom')
      },
    }
    const res = await GET(get('view=overview'))
    expect(res.status).toBe(503)
    expect(JSON.stringify(await res.json())).not.toContain('boom')
  })

  it('breaks the overview down by chain, type and app', async () => {
    const res = await GET(get('view=overview'))
    const body = (await res.json()) as {
      chains: { chain: string }[]
      types: { type: string }[]
      venues: { venue: string }[]
      naira: { chain: string; ngn: number }[]
      ngnPerUsd: number | null
    }
    expect(body.chains.map((c) => c.chain)).toEqual(['sui'])
    expect(body.types.map((t) => t.type)).toEqual(['stake'])
    expect(body.venues.map((v) => v.venue)).toEqual(['cetus'])
    expect(body.naira).toEqual([{ chain: 'sui', orders: 1, ngn: 28000 }])
    expect(body.ngnPerUsd).toBe(1400)
  })

  it('answers off-ramps on every chain with a deposit link on the chain each ran on', async () => {
    const res = await GET(get('view=payouts'))
    const body = (await res.json()) as {
      offRamps: { attention: { explorerUrl: string }[]; byChain: { chain: string }[] }
    }
    expect(body.offRamps.byChain.map((c) => c.chain)).toEqual(['sui'])
    expect(body.offRamps.attention[0]?.explorerUrl).toBe(
      'https://suiscan.xyz/mainnet/tx/SuiDigest1'
    )
  })
})
