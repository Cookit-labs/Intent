import { Alert, Linking } from 'react-native'

import { REAL_MONEY } from '../backend'
import { accountUrl, txUrl } from '../money/explorer'
import { shortAddress } from '../money/recipient'
import { PREVIEW } from '../preview'

import type { Detail } from './Details'

function open(url: string) {
  if (PREVIEW) {
    Alert.alert(
      'This payment was only a sample',
      'It is not on Stellar, so there is no page for it. A real one opens on Stellar Expert.'
    )
    return
  }
  Linking.openURL(url).catch(() => undefined)
}

/** Opens a payment's page, or `undefined` when it has none. */
export function openTx(hash: string | undefined): (() => void) | undefined {
  const url = hash === undefined ? undefined : txUrl(hash, REAL_MONEY)
  return url === undefined ? undefined : () => open(url)
}

/** The line that names a payment and opens its page. Nothing while it isn't known. */
export function txRows(hash: string | undefined): Detail[] {
  const onOpen = openTx(hash)
  if (hash === undefined || onOpen === undefined) return []
  return [{ label: 'Transaction ID', value: shortAddress(hash), onOpen }]
}

export function addressRows(label: string, address: string | undefined): Detail[] {
  if (address === undefined) return []
  const url = accountUrl(address, REAL_MONEY)
  return url === undefined ? [] : [{ label, value: shortAddress(address), onOpen: () => open(url) }]
}
