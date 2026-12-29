import { NextResponse } from 'next/server'

import { signedInRoute } from '../../../../lib/accounts/http'
import { balanceUsd } from '../../../../lib/accounts/payments'
import { fetchMarketPrices } from '../../../../lib/swap/prices'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = signedInRoute('read', async ({ account, accounts }) => {
  // The address still matters when a balance can't be read.
  const balance = await fetchMarketPrices()
    .then((prices) => balanceUsd(accounts, account.address, prices))
    .catch(() => undefined)
  return NextResponse.json({
    accounts: [{ chain: account.chain, address: account.address }],
    ...(balance === undefined ? {} : { balanceUsd: balance }),
  })
})
