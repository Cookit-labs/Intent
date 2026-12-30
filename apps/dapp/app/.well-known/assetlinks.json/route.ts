import { NextResponse } from 'next/server'

import { androidAppLinks } from '../../../lib/accounts/chain'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Android asks for this before it lets the app use this domain's passkeys. */
export function GET(): NextResponse {
  return NextResponse.json(androidAppLinks())
}
