import { useCallback } from 'react'

import { save, useSaved } from './useSaved'

export const setFlag = (name: string, value: boolean) => save(name, value ? 'yes' : 'no')

/** A yes or no this phone remembers. `undefined` until it has been read. */
export function useFlag(name: string): [boolean | undefined, (value: boolean) => void] {
  const [saved] = useSaved(name)
  const change = useCallback((value: boolean) => setFlag(name, value), [name])
  return [saved === undefined ? undefined : saved === 'yes', change]
}
