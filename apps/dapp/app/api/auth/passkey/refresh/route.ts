import { NextResponse } from 'next/server'

import { accountRoute, problem } from '../../../../../lib/accounts/http'
import { createAccessToken } from '../../../../../lib/server/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Swaps a refresh token for new tokens. */
export const POST = accountRoute('auth', async ({ body, store }) => {
  const token = body['refreshToken']
  const next = typeof token === 'string' ? await store.rotate(token) : undefined
  if (next === undefined) return problem(401, 'signed_out', 'Please sign in again.')
  return NextResponse.json({
    accessToken: createAccessToken(next.userId),
    refreshToken: next.token,
  })
})
