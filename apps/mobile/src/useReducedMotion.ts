import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

// What the phone last said, so a later screen can start moving at once.
let known: boolean | undefined

/** Whether the person asked their phone for less motion. `undefined` until the phone has answered. */
export function useReducedMotion(): boolean | undefined {
  const [reduced, setReduced] = useState(known)
  useEffect(() => {
    const learn = (next: boolean) => {
      known = next
      setReduced(next)
    }
    AccessibilityInfo.isReduceMotionEnabled().then(learn, () => learn(false))
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', learn)
    return () => listener.remove()
  }, [])
  return reduced
}
