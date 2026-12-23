/** The mobile app's id on both stores. Matches `apps/mobile/app.json`. */
const APP_ID = 'xyz.runintent.app'

const TEAM_ID = /^[A-Z0-9]{10}$/
const SHA256 = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/

/**
 * What iOS reads before it lets the app use this domain's passkeys. `undefined` when the team id is
 * missing or malformed: a wrong file is cached by Apple, a missing one is simply asked for again.
 */
export function appleAssociation(teamId: string | undefined) {
  const id = teamId?.trim() ?? ''
  if (!TEAM_ID.test(id)) return undefined
  return { webcredentials: { apps: [`${id}.${APP_ID}`] } }
}

/** What Android reads. `fingerprints` is a comma-separated list, one per signing certificate. */
export function androidAssetLinks(fingerprints: string | undefined) {
  const certs = (fingerprints ?? '')
    .split(',')
    .map((cert) => cert.trim().toUpperCase())
    .filter((cert) => cert !== '')
  if (certs.length === 0 || !certs.every((cert) => SHA256.test(cert))) return undefined
  return [
    {
      relation: [
        'delegate_permission/common.handle_all_urls',
        'delegate_permission/common.get_login_creds',
      ],
      target: {
        namespace: 'android_app',
        package_name: APP_ID,
        sha256_cert_fingerprints: certs,
      },
    },
  ]
}

export function associationResponse(body: object | undefined): Response {
  return body === undefined
    ? new Response('Not found', { status: 404 })
    : Response.json(body, { headers: { 'cache-control': 'public, max-age=3600' } })
}
