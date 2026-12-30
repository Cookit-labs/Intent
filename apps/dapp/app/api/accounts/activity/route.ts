import { NextResponse } from 'next/server'

import { history } from '../../../../lib/accounts/history'
import { signedInRoute } from '../../../../lib/accounts/http'
import { fromBaseUnits } from '../../../../lib/swap/assets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** The first time, a week of the network is read. */
export const maxDuration = 60

/** Money that reached or left the account, newest first. */
export const GET = signedInRoute('read', async ({ account, ...services }) => {
  const transfers = await history(services, account)
  return NextResponse.json({
    transfers: transfers.map(({ units, at, ...moved }) => ({
      ...moved,
      amount: fromBaseUnits(units.toString()).replace(/\.?0+$/, ''),
      at: at.toISOString(),
    })),
  })
})
