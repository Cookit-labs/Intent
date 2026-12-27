import { getItemAsync, setItemAsync } from 'expo-secure-store'
import { useCallback, useEffect, useState } from 'react'

/** A yes or no this phone remembers between launches. `undefined` until it has been read. */
export function useFlag(name: string): [boolean | undefined, (value: boolean) => void] {
  const key = `intent.${name}`
  const [flag, setFlag] = useState<boolean>()
  useEffect(() => {
    getItemAsync(key).then(
      (saved) => setFlag(saved === 'yes'),
      () => setFlag(false)
    )
  }, [key])
  const change = useCallback(
    (value: boolean) => {
      setFlag(value)
      // Forgetting it only means being asked or shown again.
      setItemAsync(key, value ? 'yes' : 'no').catch(() => undefined)
    },
    [key]
  )
  return [flag, change]
}
