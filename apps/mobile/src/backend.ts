// Expo's own fetch, because it hands over a streamed answer as it arrives. The race needs that.
import { fetch } from 'expo/fetch'

import { createApi } from './account/api'
import { passkeyDevice } from './account/passkey'
import { sessionStore } from './account/store'
import { createMoneyApi, type Spend } from './money/api'
import { createSpend } from './money/spend'

const network = process.env.EXPO_PUBLIC_STELLAR_NETWORK as string | undefined
// The backend's default is testnet, where a real deposit would be lost.
if (!__DEV__ && network !== 'testnet' && network !== 'mainnet') {
  throw new Error('This build needs EXPO_PUBLIC_STELLAR_NETWORK set to testnet or mainnet.')
}

/** What a deposit must be sent on. Anything that isn't mainnet is play money. */
export const NETWORK_NAME = network === 'mainnet' ? 'Stellar' : 'Stellar testnet'

let signedOut: (() => void) | undefined

/** Hears when the backend ends the session. Returns how to stop. */
export function onSignedOut(listener: () => void): () => void {
  signedOut = listener
  return () => {
    if (signedOut === listener) signedOut = undefined
  }
}

/** The one connection to the backend. Everything signed in goes through `api.call`. */
export const api = createApi({
  baseUrl:
    (process.env.EXPO_PUBLIC_API_URL as string | undefined) ?? 'https://app.runintent.xyz/api',
  store: sessionStore,
  onSignedOut: () => signedOut?.(),
  fetch: fetch as unknown as typeof globalThis.fetch,
  ...(network === undefined ? {} : { network }),
})

export const money = createMoneyApi(api.call)

export const newSpend = (spend: Spend, raceId?: string) =>
  createSpend({ api: money, passkey: passkeyDevice, store: sessionStore }, spend, raceId)
