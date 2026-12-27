import { useEffect, useState } from 'react'

import { money } from './backend'

/** What the backend can trade. XLM works without asking, so a failure only means fewer choices. */
export function useAssets(): string[] {
  const [assets, setAssets] = useState(['XLM'])
  useEffect(() => {
    let gone = false
    money
      .assets()
      .then((next) => {
        if (!gone) setAssets(next)
      })
      .catch(() => undefined)
    return () => {
      gone = true
    }
  }, [])
  return assets
}
