import { NextResponse } from 'next/server'

import { problem, signedInRoute } from '../../../../lib/accounts/http'
import { PaymentRefused, buildTransfer } from '../../../../lib/accounts/payments'
import { buildSwap } from '../../../../lib/accounts/swap'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
/** A first payment opens the account on the network before it is built. */
export const maxDuration = 60

/** What isn't possible yet, in words for the person who asked. */
const NOT_YET: Record<string, string> = {
  offramp: "Off-ramps from an Intent account aren't open yet.",
  add_signer: "Recovery isn't open yet.",
}

/** Builds a payment, and returns what the owner's passkey has to sign. */
export const POST = signedInRoute('build', async ({ body, account, ...services }) => {
  const action = String(body['action'])
  const build = { transfer: buildTransfer, swap: buildSwap }[action]
  if (build === undefined) {
    return problem(400, 'not_open', NOT_YET[action] ?? "Intent can't do that.")
  }
  try {
    return NextResponse.json(await build(services, account, body))
  } catch (e) {
    if (e instanceof PaymentRefused) return problem(400, 'refused', e.message)
    throw e
  }
})
