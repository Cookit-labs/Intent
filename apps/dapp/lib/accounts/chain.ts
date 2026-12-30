import {
  STELLAR_TESTNET_ACCOUNTS,
  createStellarAccounts,
  type ChainAccountAdapter,
  type RelyingParty,
} from '@intent/accounts'
import { activeNetwork, stellarNetwork } from '@intent/config'

/** Undefined on mainnet, where there is no factory yet: the contracts are unaudited. */
export function stellarAccounts(): ChainAccountAdapter | undefined {
  if (activeNetwork() !== 'testnet') return undefined
  return createStellarAccounts({
    deployment: STELLAR_TESTNET_ACCOUNTS,
    networkPassphrase: stellarNetwork.networkPassphrase,
    rpcUrl: stellarNetwork.sorobanRpcUrl,
  })
}

/**
 * The domain passkeys belong to, and the apps and sites that may use them. `PASSKEY_ORIGINS` adds
 * Android apps, as `android:apk-key-hash:<hash of the signing certificate>`, separated by commas.
 */
export function relyingParty(env: Record<string, string | undefined> = process.env): RelyingParty {
  const id = env['PASSKEY_RP_ID']?.trim() || 'runintent.xyz'
  const more = (env['PASSKEY_ORIGINS'] ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '')
  return { id, origins: [`https://${id}`, ...more] }
}

const ANDROID = 'android:apk-key-hash:'

/** The Android apps in `PASSKEY_ORIGINS`, in the form the phone looks for on the domain. */
export function androidAppLinks(env: Record<string, string | undefined> = process.env): object[] {
  const fingerprints = relyingParty(env)
    .origins.filter((origin) => origin.startsWith(ANDROID))
    .map((origin) => Buffer.from(origin.slice(ANDROID.length), 'base64url'))
    .map((hash) => [...hash].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':'))
  if (fingerprints.length === 0) return []
  return [
    {
      // Google's passkey guide lists both.
      relation: [
        'delegate_permission/common.handle_all_urls',
        'delegate_permission/common.get_login_creds',
      ],
      target: {
        namespace: 'android_app',
        package_name: 'xyz.runintent.app',
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ]
}
