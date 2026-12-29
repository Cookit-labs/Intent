import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store'
import { useCallback, useEffect, useSyncExternalStore } from 'react'

const known = new Map<string, string | null>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function learn(key: string, value: string | null) {
  known.set(key, value)
  listeners.forEach((listener) => listener())
}

export function save(name: string, value: string) {
  const key = `intent.${name}`
  learn(key, value)
  // Forgetting it only means being asked or shown again.
  setItemAsync(key, value).catch(() => undefined)
}

/** Takes it off this phone. */
export function forget(name: string) {
  const key = `intent.${name}`
  learn(key, null)
  deleteItemAsync(key).catch(() => undefined)
}

/**
 * Something this phone remembers between launches, the same on every screen. `undefined` until it has
 * been read, and `null` when there is nothing.
 */
export function useSaved(name: string): [string | null | undefined, (value: string) => void] {
  const key = `intent.${name}`
  const value = useSyncExternalStore(subscribe, () => known.get(key))
  useEffect(() => {
    if (known.has(key)) return
    const read = (saved: string | null) => {
      // Changed while it was being read.
      if (!known.has(key)) learn(key, saved)
    }
    getItemAsync(key).then(read, () => read(null))
  }, [key])
  const change = useCallback((next: string) => save(name, next), [name])
  return [value, change]
}
