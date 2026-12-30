// Expo's own fetch, because it hands over a streamed answer as it arrives. The race needs that.
import { fetch } from 'expo/fetch'

import { createApi } from './account/api'
import { Problem } from './account/errors'
import { passkeyDevice } from './account/passkey'
import { sessionStore } from './account/store'
import { transcribe, type VoiceNote } from './chat/transcribe'
import { createMoneyApi, type Quote, type Spend } from './money/api'
import type { Pair } from './money/chains'
import { createSpend } from './money/spend'
import { currentSample, PREVIEW, previewDevice } from './preview'
import { sampleFetch, sampleQuote } from './preview/account'
import { createSweepApi } from './sweep/sweep'

/** Without Expo's generated types, which CI doesn't have, these settings have no type. */
const setting = (value: unknown) => (typeof value === 'string' ? value : undefined)

const network = setting(process.env.EXPO_PUBLIC_STELLAR_NETWORK)
// The backend's default is testnet, where a real deposit would be lost.
if (!__DEV__ && network !== 'testnet' && network !== 'mainnet') {
  throw new Error('This build needs EXPO_PUBLIC_STELLAR_NETWORK set to testnet or mainnet.')
}

/** What a deposit must be sent on. Anything that isn't mainnet is play money. */
export const NETWORK_NAME = network === 'mainnet' ? 'Stellar' : 'Stellar testnet'

/** Whether payments are on the network with real money, for links to the explorer. */
export const REAL_MONEY = network === 'mainnet'

const baseUrl = setting(process.env.EXPO_PUBLIC_API_URL) ?? 'https://app.runintent.xyz/api'

/** About what a Stellar payment takes, signature check included. */
const SAMPLE_SENDING_MS = 2600

/** This phone's passkeys, or a pretend face unlock in Expo Go. */
export const device = PREVIEW ? previewDevice : passkeyDevice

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
  baseUrl,
  store: sessionStore,
  onSignedOut: () => signedOut?.(),
  fetch: PREVIEW
    ? sampleFetch(baseUrl, currentSample, SAMPLE_SENDING_MS)
    : (fetch as unknown as typeof globalThis.fetch),
  ...(network === undefined ? {} : { network }),
})

export const money = createMoneyApi(api.call)

export const sweep = createSweepApi(api.call)

/** Goes to the real backend even from the sample account: it only turns sound into text. */
export const writeOut = (note: VoiceNote) => transcribe(baseUrl, note)

/** The backend can only price a swap within Stellar. Only the sample account gets past that. */
export function priceSwap({ from, to }: Pair, amount: string): Promise<Quote> {
  if (from.chain === 'stellar' && to.chain === 'stellar') {
    return money.quote(from.code, to.code, amount)
  }
  if (PREVIEW) return Promise.resolve(sampleQuote(from.code, to.code, amount))
  return Promise.reject(
    new Problem('refused', { message: "Swaps between blockchains aren't open yet." })
  )
}

export const newSpend = (spend: Spend, raceId?: string) =>
  createSpend({ api: money, passkey: device, store: sessionStore }, spend, raceId)
