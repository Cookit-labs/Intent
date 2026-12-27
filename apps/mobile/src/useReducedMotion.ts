import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

/** Whether the person asked their phone for less motion. `undefined` until the phone has answered. */
export function useReducedMotion(): boolean | undefined {
  const [reduced, setReduced] = useState<boolean>()
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced, () => setReduced(false))
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced)
    return () => listener.remove()
  }, [])
  return reduced
}
