import { appleAssociation, associationResponse } from '../../../lib/app-association'

export const dynamic = 'force-dynamic'

export function GET(): Response {
  return associationResponse(appleAssociation(process.env['APPLE_TEAM_ID']))
}
