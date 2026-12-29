import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'

import { sweep } from '../backend'

import type { SmallCoin } from './sweep'

/** What is left over on every blockchain, read again each time the screen is opened. */
export function useSmallCoins(): SmallCoin[] {
  const [coins, setCoins] = useState<SmallCoin[]>([])
  useFocusEffect(
    useCallback(() => {
      let gone = false
      // An extra on Home: when it can't be read, there is simply no card.
      sweep.coins().then(
        (next) => {
          if (!gone) setCoins(next)
        },
        () => undefined
      )
      return () => {
        gone = true
      }
    }, [])
  )
  return coins
}
