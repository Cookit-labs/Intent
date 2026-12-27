import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { loadMarket, type Market } from '../money/market'

const FRESH_MS = 60_000

let kept: { market: Market; at: number } | undefined

/** The newest prices, asked for at most once a minute. An empty market means they couldn't be read. */
export function useMarket(): { market: Market | undefined; reload: () => void } {
  const [market, setMarket] = useState(kept?.market)
  const reload = useCallback(() => {
    loadMarket()
      .catch(() => ({}))
      .then((next: Market) => {
        // An old price with a chart is more use than none, but only for as long as the app is open.
        if (Object.keys(next).length === 0) return setMarket((now) => now ?? next)
        kept = { market: next, at: Date.now() }
        setMarket(next)
      })
      .catch(() => undefined)
  }, [])
  useFocusEffect(
    useCallback(() => {
      if (kept === undefined || Date.now() - kept.at > FRESH_MS) reload()
    }, [reload])
  )
  return { market, reload }
}
