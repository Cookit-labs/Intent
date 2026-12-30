import { NextResponse } from 'next/server'

import { holdings } from '../../../../lib/accounts/holdings'
import { signedInRoute } from '../../../../lib/accounts/http'
import { fetchMarketPrices } from '../../../../lib/swap/prices'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = signedInRoute('read', async ({ account, accounts }) => {
  // The address still matters when a balance can't be read.
  const held = await fetchMarketPrices()
    .then((prices) => holdings(accounts, account.address, prices))
    .catch(() => ({}))
  return NextResponse.json({
    accounts: [{ chain: account.chain, address: account.address }],
    ...held,
  })
})
