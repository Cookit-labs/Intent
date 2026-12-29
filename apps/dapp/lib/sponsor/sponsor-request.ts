import { activeNetwork, isMultiNetwork } from '@intent/config'

import { gateEnabled } from '../server/access-gate'
import { readAccessFromRequest, readSessionFromRequest } from '../server/session'
import {
  sponsorForSubmission,
  type SponsoredSubmission,
  type SponsorForSubmissionOptions,
} from './sponsor'

/**
 * Sponsorship for a request, behind the access gate.
 *
 * The gate (`middleware.ts`) stands in front of the pages and deliberately
 * not the API, so on its own it decides who sees the app, not who spends the
 * sponsor. This is the other half: when the gate is on, the sponsor pays
 * only for a request that carries the session the gate issues. A request
 * without one is not refused — the user's own signed transaction goes out
 * exactly as before sponsorship existed, paying its own fee — it is simply
 * not paid for, with the reason named. When the gate is off nothing here
 * applies and `sponsorForSubmission` decides as it always did.
 *
 * Decided before Horizon or the ledger is asked anything, so an anonymous
 * caller costs the deployment no round trip. A session that cannot be
 * verified — forged, expired, or with no `AUTH_SECRET` to check it against —
 * is no session.
 *
 * One helper, called by every submit route, so the rule cannot be applied
 * to five routes and forgotten on the sixth.
 */
export async function sponsorForRequest(
  request: Request,
  signedXdr: string,
  account: string,
  options: SponsorForSubmissionOptions = {}
): Promise<SponsoredSubmission> {
  if (lacksSession(request, options.env)) {
    return { xdr: signedXdr, sponsored: false, reason: 'no_session' }
  }
  return sponsorForSubmission(signedXdr, account, options)
}

/**
 * Whether the gate is on and the request carries no session it issued: the
 * case in which the sponsor pays for nothing.
 */
export function lacksSession(
  request: Request,
  env: Record<string, string | undefined> = process.env
): boolean {
  return (
    gateEnabled(env, isMultiNetwork() ? activeNetwork() : undefined) &&
    readSessionFromRequest(request) === undefined &&
    readAccessFromRequest(request) === undefined
  )
}
