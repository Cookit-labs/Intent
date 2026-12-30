import { NextResponse } from 'next/server'

import { accountRoute } from '../../../../../lib/accounts/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Signs this device out, and no other. */
export const POST = accountRoute('auth', async ({ body, store }) => {
  if (typeof body['refreshToken'] === 'string') await store.revoke(body['refreshToken'])
  return NextResponse.json({ ok: true })
})
