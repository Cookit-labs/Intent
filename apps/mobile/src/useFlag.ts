import { getItemAsync, setItemAsync } from 'expo-secure-store'
import { useCallback, useEffect, useSyncExternalStore } from 'react'

const known = new Map<string, boolean>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function learn(key: string, value: boolean) {
  known.set(key, value)
  listeners.forEach((listener) => listener())
}

export function setFlag(name: string, value: boolean) {
  const key = `intent.${name}`
  learn(key, value)
  // Forgetting it only means being asked or shown again.
  setItemAsync(key, value ? 'yes' : 'no').catch(() => undefined)
}

/**
 * A yes or no this phone remembers between launches, the same on every screen. `undefined` until it
 * has been read.
 */
export function useFlag(name: string): [boolean | undefined, (value: boolean) => void] {
  const key = `intent.${name}`
  const flag = useSyncExternalStore(subscribe, () => known.get(key))
  useEffect(() => {
    if (known.has(key)) return
    const read = (value: boolean) => {
      // Changed while it was being read.
      if (!known.has(key)) learn(key, value)
    }
    getItemAsync(key).then(
      (saved) => read(saved === 'yes'),
      () => read(false)
    )
  }, [key])
  const change = useCallback((value: boolean) => setFlag(name, value), [name])
  return [flag, change]
}
