import { Asset } from '@stellar/stellar-sdk'
import { stellarNetwork } from '@intent/config'
import { NextResponse } from 'next/server'

import { problem, signedInRoute } from '../../../../lib/accounts/http'
import { whoSigned } from '../../../../lib/accounts/passkeys'
import { USDC } from '../../../../lib/swap/assets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Forgets someone. Needs a fresh passkey approval, and an account with nothing left in it. */
export const POST = signedInRoute('auth', async ({ body, account, store, accounts }) => {
  const signer = await whoSigned(store, body['credential'])
  if (typeof signer !== 'object' || signer.userId !== account.userId) {
    return problem(403, 'rejected', "We couldn't confirm your passkey. Please try again.")
  }
  // The passkey's public key goes too, and an account can't be opened without it.
  for (const asset of [Asset.native(), new Asset(USDC.code, USDC.issuer)]) {
    const held = await accounts.balance(
      account.address,
      asset.contractId(stellarNetwork.networkPassphrase)
    )
    if (held > BigInt(0)) {
      return problem(
        409,
        'not_empty',
        'Your account still has money in it. Send it somewhere else first.'
      )
    }
  }
  await store.erase(account.userId)
  return NextResponse.json({ ok: true })
})
