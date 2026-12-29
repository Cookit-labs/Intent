import { NextResponse } from 'next/server'

import { accountRoute, problem } from '../../../../../lib/accounts/http'
import { whoSigned } from '../../../../../lib/accounts/passkeys'
import { createAccessToken } from '../../../../../lib/server/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Signs someone in with their passkey. */
export const POST = accountRoute('auth', async ({ body, store }) => {
  const account = await whoSigned(store, body['credential'])
  if (account === undefined) {
    return problem(401, 'rejected', "We couldn't confirm your passkey. Please try again.")
  }
  if (account === 'no_account') {
    return problem(404, 'no_account', "That passkey isn't linked to an Intent account.")
  }
  return NextResponse.json({
    accessToken: createAccessToken(account.userId),
    refreshToken: await store.signIn(account.userId),
  })
})
