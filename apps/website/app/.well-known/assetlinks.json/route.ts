import { androidAssetLinks, associationResponse } from '../../../lib/app-association'

export const dynamic = 'force-dynamic'

export function GET(): Response {
  return associationResponse(androidAssetLinks(process.env['ANDROID_CERT_SHA256']))
}
