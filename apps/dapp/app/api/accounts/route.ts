import { activeNetwork } from '@intent/config'
import { NextResponse } from 'next/server'

import { accountRoute, problem } from '../../../lib/accounts/http'
import { newPasskey } from '../../../lib/accounts/passkeys'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** Registers a new passkey. Its account is only opened on the network when it first pays. */
export const POST = accountRoute('auth', async ({ body, store, accounts }) => {
  const passkey = await newPasskey(store, body['credential'])
  if (passkey === undefined) {
    return problem(400, 'rejected', "We couldn't confirm your passkey. Please try again.")
  }
  const { chain } = accounts
  const address = accounts.predictAddress(passkey.publicKey)
  const added = await store.addAccount({ ...passkey, chain, network: activeNetwork(), address })
  if (!added) return problem(409, 'registered', 'This passkey already has an account.')
  return NextResponse.json({ accounts: [{ chain, address }] })
})
