import { stellarNetwork } from '@intent/config'
import { NextResponse } from 'next/server'

import { enforceRateLimit } from '../../../../lib/server/rate-limit'
import {
  sponsorSmartAccount,
  type SmartAccountRefusal,
} from '../../../../lib/sponsor/smart-account'
import { lacksSession } from '../../../../lib/sponsor/sponsor-request'
import { submitSignedSwap } from '../../../../lib/swap/submit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** What each refusal tells the person, and the status it is sent with. */
const REFUSALS: Record<SmartAccountRefusal, { status: number; message: string }> = {
  no_sponsor: { status: 503, message: 'Fee sponsorship is not set up on this deployment.' },
  no_ledger: { status: 503, message: 'Fee sponsorship is not set up on this deployment.' },
  invalid_account: { status: 400, message: 'The account must be a smart account address.' },
  unreadable: { status: 400, message: 'The transaction could not be read.' },
  not_sponsor_source: { status: 403, message: 'This transaction was not built for sponsorship.' },
  not_contract_call: { status: 403, message: 'Only a single contract call can be sponsored.' },
  source_account_auth: {
    status: 403,
    message: 'The transaction asks the sponsor to authorise something.',
  },
  foreign_auth: { status: 403, message: 'The transaction is authorised by another account.' },
  fee_over_cap: { status: 403, message: 'The fee is higher than the sponsor pays.' },
  not_built_here: {
    status: 403,
    message: 'This transaction was not built by Intent, or was already sent.',
  },
  busy: {
    status: 503,
    message: 'Too many payments are going out right now. Nothing was sent. Try again in a moment.',
  },
  daily_budget: {
    status: 429,
    message: 'Sponsored fees are used up for today. Try again tomorrow.',
  },
  account_count_cap: {
    status: 429,
    message: 'This account has reached its sponsored transactions for today.',
  },
  account_fee_cap: {
    status: 429,
    message: 'This account has reached its sponsored fees for today.',
  },
}

interface Body {
  xdr?: unknown
  account?: unknown
}

/**
 * Signs and submits a smart account's transaction with the sponsor as its
 * source, so the account pays nothing. Limited per IP and per account, and,
 * when the access gate is on, only for a request with a session: a smart
 * account cannot pay its own way, so without one the request is refused
 * rather than sent unsponsored.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let body: Body | undefined
  try {
    body = (await request.json()) as Body
  } catch {
    body = undefined
  }

  // Limited before anything is refused, so a bad body still counts.
  const limited = await enforceRateLimit(
    request,
    'submit',
    typeof body?.account === 'string' ? body.account : undefined
  )
  if (limited !== undefined) return limited

  if (body === undefined) return NextResponse.json({ error: 'invalid_body' }, { status: 400 })
  if (typeof body.xdr !== 'string' || body.xdr === '') {
    return NextResponse.json({ error: 'xdr is required' }, { status: 400 })
  }
  if (typeof body.account !== 'string' || body.account === '') {
    return NextResponse.json({ error: 'account is required' }, { status: 400 })
  }

  if (lacksSession(request)) {
    return NextResponse.json(
      { error: 'no_session', message: 'Sign in to send from a smart account.' },
      { status: 401 }
    )
  }

  const sponsored = await sponsorSmartAccount(body.xdr, body.account)
  if (!sponsored.ok) {
    const { status, message } = REFUSALS[sponsored.reason]
    return NextResponse.json({ error: sponsored.reason, message }, { status })
  }

  const result = await submitSignedSwap(sponsored.xdr)
  // Without a verdict it may still land and use up its number, so the turn is left to run out.
  if (result.ok || (result.reason !== 'unconfirmed' && result.reason !== 'network_error')) {
    await sponsored.release()
  }
  if (!result.ok) return NextResponse.json(result)

  return NextResponse.json({
    ...result,
    feeSponsored: true,
    feeStroops: sponsored.feeStroops,
    explorerUrl: `${stellarNetwork.blockExplorerUrl}/tx/${result.hash}`,
  })
}
