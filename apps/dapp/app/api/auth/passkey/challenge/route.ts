import { NextResponse } from 'next/server'

import { accountRoute } from '../../../../../lib/accounts/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Something random for a passkey to sign, good for one use within two minutes. */
export const POST = accountRoute('auth', async ({ store }) =>
  NextResponse.json({ challenge: await store.newChallenge() })
)
