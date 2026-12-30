import { activeNetwork, isMultiNetwork } from '@intent/config'
import { NextResponse } from 'next/server'

import { getPool, withTimeout, type QueryFn } from './db'

/**
 * Fixed-window rate limits, counted in Postgres.
 *
 * Postgres rather than memory because the app runs as serverless functions,
 * and a counter in one instance's memory limits nothing. Postgres rather
 * than Redis because everything else here is already Postgres, and one
 * database is one service to run. A fixed window is the simplest thing that holds: one
 * upsert per request, one row per (key, window), the count coming back on
 * the same round trip.
 *
 * The rule when the database cannot be reached is to allow. A limiter exists
 * to keep the app up under abuse; one that takes the app down when its own
 * store blinks has the priorities backwards. It says so once, in the log,
 * and is then quiet until the process restarts.
 */

export type RateLimitFamily =
  | 'build'
  | 'read'
  | 'submit'
  | 'compete'
  | 'resolve'
  | 'standing'
  | 'auth'
  | 'support'
  | 'voice'

export interface RateLimitWindow {
  limit: number
  windowSeconds: number
}

/**
 * Per family, per key, per window. A key is one address or one account, so
 * these are what a single caller gets, not what the deployment serves. The
 * costly families are `compete`, which runs several models, and `build`,
 * which simulates against the RPC; `submit` is the one that spends the
 * sponsor's balance.
 */
export const RATE_LIMIT_DEFAULTS: Readonly<Record<RateLimitFamily, RateLimitWindow>> = {
  build: { limit: 30, windowSeconds: 60 },
  // Balance reads, which a measure after a swap repeats and must not spend from what builds.
  read: { limit: 120, windowSeconds: 60 },
  submit: { limit: 10, windowSeconds: 60 },
  // Four a minute, not ten: compete is the one family where every request
  // is several paid model calls (DeepSeek, Claude, up to two OpenRouter
  // seats), so the per-minute window bounds burst cost. It is not the real
  // backstop against sustained abuse — that is the daily cap below, because
  // a caller who rotates IPs (or never connects a wallet) is still bound by
  // it even though the per-minute window resets for them every time.
  compete: { limit: 4, windowSeconds: 60 },
  resolve: { limit: 30, windowSeconds: 60 },
  standing: { limit: 30, windowSeconds: 60 },
  auth: { limit: 10, windowSeconds: 60 },
  // The help assistant: every message is one paid model call.
  support: { limit: 10, windowSeconds: 60 },
  // One short recording each, on the free Groq allowance the agents also use.
  voice: { limit: 15, windowSeconds: 60 },
}

/**
 * A second, independent cap alongside the per-minute window, for families
 * where the per-minute number alone does not bound a day's worst case.
 * Checked as its own key in its own (much longer) window, so a caller who
 * never trips the per-minute limit can still be stopped from sustaining it
 * for hours. Absent for every family but `compete` today: the others are
 * either free (OpenRouter, Groq) or already bounded elsewhere (`submit`
 * spends the sponsor's balance, which is its own backstop).
 *
 * 150/day keeps a single key's worst-case Claude spend at roughly $2 (150
 * races * ~$0.0136/race, from providers.ts's own pricing) and keeps one
 * caller from alone exhausting OpenRouter's shared 50-request daily free
 * allowance or a meaningful slice of Groq's.
 */
export const RATE_LIMIT_DAILY: Readonly<Partial<Record<RateLimitFamily, RateLimitWindow>>> = {
  compete: { limit: 150, windowSeconds: 24 * 60 * 60 },
  support: { limit: 100, windowSeconds: 24 * 60 * 60 },
  voice: { limit: 200, windowSeconds: 24 * 60 * 60 },
}

type Env = Record<string, string | undefined>

/**
 * The family's window, or the `RATE_LIMIT_<FAMILY>=count/seconds` override
 * when it parses. An override that does not parse keeps the default rather
 * than opening the family up: a typo in a limit should not remove it.
 */
export function limitFor(family: RateLimitFamily, env: Env = process.env): RateLimitWindow {
  const raw = env[`RATE_LIMIT_${family.toUpperCase()}`]
  const match = raw === undefined ? null : /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(raw)
  if (match !== null) {
    const limit = Number(match[1])
    const windowSeconds = Number(match[2])
    if (limit > 0 && windowSeconds > 0) return { limit, windowSeconds }
  }
  return RATE_LIMIT_DEFAULTS[family]
}

/**
 * The family's daily cap, or the `RATE_LIMIT_<FAMILY>_DAILY=count/seconds`
 * override when it parses. Undefined when the family has no daily cap and
 * none was configured — `enforceRateLimit` then checks only the per-minute
 * window, as every family did before this existed.
 */
export function dailyLimitFor(
  family: RateLimitFamily,
  env: Env = process.env
): RateLimitWindow | undefined {
  const raw = env[`RATE_LIMIT_${family.toUpperCase()}_DAILY`]
  const match = raw === undefined ? null : /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(raw)
  if (match !== null) {
    const limit = Number(match[1])
    const windowSeconds = Number(match[2])
    if (limit > 0 && windowSeconds > 0) return { limit, windowSeconds }
  }
  return RATE_LIMIT_DAILY[family]
}

export interface RateLimitInput {
  key: string
  limit: number
  windowSeconds: number
  now?: Date
}

export interface RateLimitDecision {
  allowed: boolean
  /** Requests left in this window after this one. */
  remaining: number
  /** Seconds until the window resets when refused; 0 when allowed. */
  retryAfterSeconds: number
}

export interface RateLimiter {
  ensureSchema: () => Promise<void>
  check: (input: RateLimitInput) => Promise<RateLimitDecision>
  /** Drops the windows that started before `before`. */
  purge: (before: Date) => Promise<void>
}

/**
 * The table, as the migration file also states it. Duplicated for the same
 * reason as `STANDING_RULES_DDL`: the migration runs only at first container
 * init, and this runs on first use. Keep the two in sync.
 */
export const RATE_LIMITS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key          TEXT        NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    count        INTEGER     NOT NULL DEFAULT 0,
    PRIMARY KEY (key, window_start)
  )`,
  `CREATE INDEX IF NOT EXISTS rate_limits_window_idx ON rate_limits (window_start)`,
]

export function createRateLimiter(query: QueryFn): RateLimiter {
  return {
    async ensureSchema() {
      for (const statement of RATE_LIMITS_DDL) await query(statement)
    },

    async check({ key, limit, windowSeconds, now = new Date() }) {
      // Windows are aligned to the clock, not to the first request, so every
      // instance agrees on which row a request belongs to without reading
      // anything first.
      const windowMs = windowSeconds * 1000
      const start = Math.floor(now.getTime() / windowMs) * windowMs

      const { rows } = await query(
        `INSERT INTO rate_limits (key, window_start, count) VALUES ($1, $2, 1)
         ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
         RETURNING count`,
        [key, new Date(start).toISOString()]
      )
      const count = Number(rows[0]?.['count'] ?? 1)
      const allowed = count <= limit

      return {
        allowed,
        remaining: Math.max(0, limit - count),
        retryAfterSeconds: allowed
          ? 0
          : Math.max(1, Math.ceil((start + windowMs - now.getTime()) / 1000)),
      }
    },

    async purge(before) {
      await query(`DELETE FROM rate_limits WHERE window_start < $1`, [before.toISOString()])
    },
  }
}

/**
 * The production limiter, over the shared pool. The schema promise is cached
 * on `globalThis` for the reason the pool is: Next's dev server re-evaluates
 * modules on hot reload.
 */
const globalForLimits = globalThis as unknown as { intentRateLimitSchema?: Promise<void> }

async function getRateLimiter(): Promise<RateLimiter> {
  const pool = getPool()
  const limiter = createRateLimiter(async (sql, params) => {
    const result = await pool.query(sql, params)
    return { rows: result.rows as Record<string, unknown>[] }
  })

  if (globalForLimits.intentRateLimitSchema === undefined) {
    globalForLimits.intentRateLimitSchema = limiter.ensureSchema().catch((e: unknown) => {
      // A failed attempt must not be cached as success, or every later call
      // would skip the DDL and fail on a missing table.
      delete globalForLimits.intentRateLimitSchema
      throw e
    })
  }
  await globalForLimits.intentRateLimitSchema

  return limiter
}

export interface RateLimitDeps {
  limiter: () => Promise<RateLimiter>
  /** How long the database has to answer before the request goes through unlimited. */
  timeoutMs?: number
  env?: Env
}

/** A check that has not answered in this long is treated as unreachable. */
const CHECK_TIMEOUT_MS = 2_000
/** Windows older than this are dropped, at most hourly per process. */
const PURGE_OLDER_THAN_MS = 24 * 3_600_000
const PURGE_EVERY_MS = 3_600_000

let warnedUnreachable = false
let nextPurgeAt = 0

export async function checkRateLimit(
  input: RateLimitInput,
  deps: RateLimitDeps = { limiter: getRateLimiter }
): Promise<RateLimitDecision> {
  try {
    return await withTimeout(
      (async () => {
        const limiter = await deps.limiter()
        const decision = await limiter.check(input)
        // Housekeeping rides on a request rather than a scheduler because
        // there is no scheduler; the delete is indexed and not awaited.
        const now = Date.now()
        if (now >= nextPurgeAt) {
          nextPurgeAt = now + PURGE_EVERY_MS
          void limiter.purge(new Date(now - PURGE_OLDER_THAN_MS)).catch(() => undefined)
        }
        return decision
      })(),
      deps.timeoutMs ?? CHECK_TIMEOUT_MS
    )
  } catch (e) {
    if (!warnedUnreachable) {
      warnedUnreachable = true
      console.warn(
        `[rate-limit] database unreachable, allowing every request: ${
          e instanceof Error ? e.message : String(e)
        }`
      )
    }
    return { allowed: true, remaining: input.limit, retryAfterSeconds: 0 }
  }
}

/**
 * The address a request came from, as the proxy in front reports it.
 *
 * A header is only as honest as the proxy that sets it. On Netlify the edge
 * sets `x-nf-client-connection-ip` from the connection, so that is read
 * first; on Vercel (`VERCEL` is set) it is the platform's own headers, since
 * the Netlify one would be the client's. `x-forwarded-for` is a list whose
 * first hop is the client where the platform writes it from the connection.
 * Behind a proxy that merely appends, the first hop is the client's to
 * choose, and so is the bucket — which is why the platform's own header wins
 * when present.
 *
 * What is guarded here is a different abuse: a value too long to be an
 * address would fail the key's index, and that failure would read as
 * "database unreachable" and allow. Such a value is skipped. With no usable
 * header the request is counted under one shared key, which limits a
 * deployment with no proxy as a whole rather than not at all.
 */
const MAX_ADDRESS_LENGTH = 64

/**
 * In order of trust, per platform. Only `x-forwarded-for` is a list; the
 * first entry of the others is the whole value.
 *
 * Which header a platform can be believed about depends on whether its edge
 * strips the client's copy. Netlify strips `x-nf-client-connection-ip`;
 * Vercel does not, so there a client can send it with any value, and it must
 * not be read. Vercel sets `x-vercel-forwarded-for` and `x-real-ip` from the
 * connection and overwrites `x-forwarded-for`, so those are what it is asked.
 */
const NETLIFY_HEADERS = ['x-nf-client-connection-ip', 'x-forwarded-for', 'x-real-ip']
const VERCEL_HEADERS = ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for']

export function clientIp(request: Request, env: Env = process.env): string {
  const headers = env['VERCEL'] === undefined ? NETLIFY_HEADERS : VERCEL_HEADERS
  for (const name of headers) {
    const first = request.headers.get(name)?.split(',')[0]?.trim()
    if (first !== undefined && first !== '' && first.length <= MAX_ADDRESS_LENGTH) return first
  }
  return 'unknown'
}

/**
 * The first statement of every POST route: a 429 to return, or nothing.
 *
 * Counted by address always, and by account as well when the caller knows
 * it; either key running out refuses. The response carries `Retry-After`
 * so a client that reads headers can wait exactly long enough.
 */
export async function enforceRateLimit(
  request: Request,
  family: RateLimitFamily,
  account?: string,
  deps?: RateLimitDeps
): Promise<NextResponse | undefined> {
  const window = limitFor(family, deps?.env)
  const daily = dailyLimitFor(family, deps?.env)
  // With several networks served the allowance is per network, so use on one
  // cannot run down the other's. With one, the keys are what they always were.
  const scope = isMultiNetwork() ? `:${activeNetwork()}` : ''
  const ip = clientIp(request, deps?.env)
  const keys = [`ip:${ip}:${family}${scope}`]
  if (account !== undefined && account !== '') keys.push(`account:${account}:${family}${scope}`)

  for (const key of keys) {
    const decision = await checkRateLimit({ key, ...window }, deps)
    if (!decision.allowed) {
      return NextResponse.json(
        { error: 'rate_limited', retryAfter: decision.retryAfterSeconds },
        { status: 429, headers: { 'Retry-After': String(decision.retryAfterSeconds) } }
      )
    }
    // A distinct key, not a second check on the same one: the two windows
    // are different sizes, and sharing a key would mean the daily cap's
    // 24-hour window also governed the per-minute count.
    if (daily !== undefined) {
      const dailyDecision = await checkRateLimit({ key: `${key}:daily`, ...daily }, deps)
      if (!dailyDecision.allowed) {
        return NextResponse.json(
          { error: 'rate_limited', retryAfter: dailyDecision.retryAfterSeconds },
          { status: 429, headers: { 'Retry-After': String(dailyDecision.retryAfterSeconds) } }
        )
      }
    }
  }
  return undefined
}
