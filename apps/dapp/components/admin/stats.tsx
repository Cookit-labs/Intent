'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import type {
  AgentsReport,
  IntentsReport,
  KindRow,
  Overview,
  PairRow,
  SeriesPoint,
  WaitlistCounts,
  WalletRow,
  ChainRow,
  ChainTypeRow,
  VenueRow,
  NairaChainRow,
  SponsorDay,
} from '../../lib/server/admin-metrics'

import { scopeQuery, useScope } from './scope'

export interface Stats {
  overview: Overview
  series: SeriesPoint[]
  kinds: KindRow[]
  pairs: PairRow[]
  chains: ChainRow[]
  types: ChainTypeRow[]
  venues: VenueRow[]
  naira: NairaChainRow[]
  /** Today's naira per dollar, to show dollar totals in naira. Null when it can't be read. */
  ngnPerUsd: number | null
  sponsorDays: SponsorDay[]
  wallets: WalletRow[]
  agents: AgentsReport
  intents: IntentsReport
  waitlist: WaitlistCounts
}

interface StatsState {
  /** Null while loading, when the chain records nothing, or after a failure. */
  stats: Stats | null
  loading: boolean
  error: string | undefined
  /** False for a chain Intent does not record usage for. */
  tracked: boolean
  refresh: () => void
}

const Context = createContext<StatsState | undefined>(undefined)

const REFRESH_MS = 30_000

export function StatsProvider({ children }: { children: ReactNode }): JSX.Element {
  const { scope, range } = useScope()
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>(undefined)
  const [tick, setTick] = useState(0)

  const query = scopeQuery(scope)
  const tracked = query !== undefined

  useEffect(() => {
    setStats(null)
    setError(undefined)
    if (!tracked) {
      setLoading(false)
      return
    }
    setLoading(true)
    const controller = new AbortController()
    const get = async (view: string): Promise<Record<string, unknown>> => {
      const res = await fetch(`/api/admin/metrics?view=${view}&${query}&range=${range}`, {
        signal: controller.signal,
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error ?? 'unavailable')
      }
      return (await res.json()) as Record<string, unknown>
    }
    Promise.all(['overview', 'wallets', 'agents', 'intents', 'waitlist'].map(get))
      .then(([overview, wallets, agents, intents, waitlist]) => {
        const o = overview as unknown as Pick<
          Stats,
          | 'overview'
          | 'series'
          | 'kinds'
          | 'pairs'
          | 'chains'
          | 'types'
          | 'venues'
          | 'naira'
          | 'ngnPerUsd'
          | 'sponsorDays'
        >
        setStats({
          overview: o.overview,
          series: o.series,
          kinds: o.kinds,
          pairs: o.pairs,
          chains: o.chains,
          types: o.types,
          venues: o.venues,
          naira: o.naira,
          ngnPerUsd: o.ngnPerUsd ?? null,
          sponsorDays: o.sponsorDays,
          wallets: (wallets as unknown as Pick<Stats, 'wallets'>).wallets,
          agents: (agents as unknown as { agents: AgentsReport }).agents,
          intents: (intents as unknown as { intents: IntentsReport }).intents,
          waitlist: (waitlist as unknown as { waitlist: WaitlistCounts }).waitlist,
        })
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return
        setError(
          e instanceof Error && e.message === 'no_database'
            ? 'No database is connected, so there is nothing to count yet.'
            : 'The numbers could not be loaded. Try again in a moment.'
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [query, range, tracked, tick])

  useEffect(() => {
    if (!tracked) return
    const id = setInterval(() => setTick((t) => t + 1), REFRESH_MS)
    return () => clearInterval(id)
  }, [tracked])

  const refresh = useCallback(() => setTick((t) => t + 1), [])
  const value = useMemo(
    () => ({ stats, loading, error, tracked, refresh }),
    [stats, loading, error, tracked, refresh]
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useStats(): StatsState {
  const value = useContext(Context)
  if (value === undefined) throw new Error('useStats must be used inside the admin shell')
  return value
}

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const usdCompact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})

export function formatUsd(value: number, compact = false): string {
  return compact && Math.abs(value) >= 10_000 ? usdCompact.format(value) : usd.format(value)
}

const ngnCompact = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  notation: 'compact',
  maximumFractionDigits: 1,
})
const ngnFull = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0,
})

export function formatNgn(value: number, compact = false): string {
  return compact && Math.abs(value) >= 100_000 ? ngnCompact.format(value) : ngnFull.format(value)
}

export function formatXlm(value: number): string {
  return `${value.toLocaleString('en-US', { maximumFractionDigits: value < 1 ? 4 : 2 })} XLM`
}

export function formatCount(value: number): string {
  return value.toLocaleString('en-US')
}

export function formatPercent(value: number | null): string {
  return value === null ? 'No data' : `${Math.round(value * 100)}%`
}

export const KIND_LABELS: Record<string, string> = {
  swap: 'Swaps',
  plan: 'Standing orders',
  offer: 'Limit orders',
  send: 'Sends',
  lend: 'Lending',
  offramp: 'Off-ramps',
  stake: 'Staking',
  unstake: 'Unstaking',
  perp: 'Perpetuals',
  withdraw: 'Withdrawals',
  borrow: 'Borrows',
  claim: 'Claims',
  cancel: 'Cancellations',
  invoice: 'Invoices',
  setup: 'Setup steps',
  unknown: 'Type not recorded',
}

export function kindLabel(kind: string): string {
  return KIND_LABELS[kind] ?? kind
}

export function shortAddress(value: string): string {
  return value.length > 12 ? `${value.slice(0, 5)}…${value.slice(-5)}` : value
}
