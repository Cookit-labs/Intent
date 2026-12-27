import { getItem, setItemAsync } from 'expo-secure-store'
import { useState } from 'react'
import { Appearance } from 'react-native'

const KEY = 'intent.appearance'

export const LOOKS = [
  { id: 'auto', label: 'Auto' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
] as const
export type Look = (typeof LOOKS)[number]['id']

function saved(): Look {
  try {
    const value = getItem(KEY)
    return LOOKS.find(({ id }) => id === value)?.id ?? 'auto'
  } catch {
    return 'auto'
  }
}

let look = saved()
const apply = () => Appearance.setColorScheme(look === 'auto' ? 'unspecified' : look)

/** Before the first screen, so the app never opens in the wrong colours. */
export function startAppearance() {
  if (look !== 'auto') apply()
}

export function useLook(): [Look, (next: Look) => void] {
  const [current, setCurrent] = useState(look)
  return [
    current,
    (next) => {
      look = next
      setCurrent(next)
      apply()
      setItemAsync(KEY, next).catch(() => undefined)
    },
  ]
}
