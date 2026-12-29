import type { ChainAccountAdapter } from '@intent/accounts'
import { activeNetwork } from '@intent/config'
import { NextResponse } from 'next/server'

import { enforceRateLimit, type RateLimitFamily } from '../server/rate-limit'
import { reportError } from '../server/report'
import { readAccessFromRequest } from '../server/session'
import { stellarAccounts } from './chain'
import { getAccountStore, type AccountStore, type SmartAccount } from './store'

export function problem(status: number, error: string, message: string): NextResponse {
  return NextResponse.json({ error, message }, { status })
}

export interface AccountRequest {
  body: Record<string, unknown>
  store: AccountStore
  accounts: ChainAccountAdapter
}

/** What every account route does first: limits, reads the body, and turns a crash into a 503. */
export function accountRoute(
  family: RateLimitFamily,
  handle: (input: AccountRequest, request: Request) => Promise<NextResponse>
): (request: Request) => Promise<NextResponse> {
  return async (request) => {
    const limited = await enforceRateLimit(request, family)
    if (limited !== undefined) return limited

    const accounts = stellarAccounts()
    if (accounts === undefined) {
      return problem(503, 'not_open', "Intent accounts aren't open on this network yet.")
    }
    let body: Record<string, unknown> = {}
    if (request.method !== 'GET') {
      const parsed: unknown = await request.json().catch(() => undefined)
      if (typeof parsed !== 'object' || parsed === null) {
        return problem(400, 'invalid_body', 'The request could not be read.')
      }
      body = parsed as Record<string, unknown>
    }
    try {
      return await handle({ body, store: await getAccountStore(), accounts }, request)
    } catch (e) {
      reportError(new URL(request.url).pathname.replace('/api/', ''), e)
      return problem(503, 'unavailable', 'Intent is not available right now. Please try again.')
    }
  }
}

/** The same, for someone signed in with a passkey. */
export function signedInRoute(
  family: RateLimitFamily,
  handle: (input: AccountRequest & { account: SmartAccount }) => Promise<NextResponse>
): (request: Request) => Promise<NextResponse> {
  return accountRoute(family, async (input, request) => {
    const access = readAccessFromRequest(request)
    const account =
      access === undefined ? undefined : await input.store.byUser(access.userId, activeNetwork())
    if (account === undefined) return problem(401, 'signed_out', 'Please sign in again.')
    return handle({ ...input, account })
  })
}
