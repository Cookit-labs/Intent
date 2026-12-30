import { useEffect, useRef } from 'react'
import { Animated, Easing, StyleSheet } from 'react-native'

import { MarkPieceView } from './Mark'
import { MARK_RATIO, type MarkPiece } from './markPaths'
import type { Theme } from './theme'
import { useReducedMotion } from './useReducedMotion'

const SIZE = 168
const cubic = (t: number) => t * t * t
const out = Easing.out(cubic)

/**
 * The start-up animation. The two halves of the mark slide in from either side, the orb lands
 * between them, then the whole intro fades and hands over to the app. Under a second, and with
 * reduced motion the still mark only fades. Every value runs on the native driver, so it stays smooth while the app loads.
 */
export function Intro({ theme, onDone }: { theme: Theme; onDone: () => void }) {
  const left = useRef(new Animated.Value(0)).current
  const right = useRef(new Animated.Value(0)).current
  const orbTop = useRef(new Animated.Value(0)).current
  const orbBottom = useRef(new Animated.Value(0)).current
  const leave = useRef(new Animated.Value(0)).current

  const still = useReducedMotion()

  useEffect(() => {
    if (still === undefined) return
    const fade = Animated.timing(leave, {
      toValue: 1,
      duration: 220,
      easing: Easing.in(cubic),
      useNativeDriver: true,
    })
    const step = (value: Animated.Value, duration: number) =>
      Animated.timing(value, { toValue: 1, duration, easing: out, useNativeDriver: true })

    const parts = [left, right, orbTop, orbBottom]
    if (still) parts.forEach((part) => part.setValue(1))
    const animation = still
      ? Animated.sequence([Animated.delay(300), fade])
      : Animated.sequence([
          Animated.stagger(
            70,
            parts.map((part) => step(part, 380))
          ),
          Animated.delay(120),
          fade,
        ])
    animation.start(({ finished }) => {
      if (finished) onDone()
    })
    return () => animation.stop()
  }, [still, left, right, orbTop, orbBottom, leave, onDone])

  const slide = (value: Animated.Value, from: number) => ({
    opacity: value,
    transform: [{ translateX: value.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
  })
  const land = (value: Animated.Value) => ({
    opacity: value,
    transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }],
  })

  const pieces: [MarkPiece, object][] = [
    ['left', slide(left, -36)],
    ['right', slide(right, 36)],
    ['orbTop', land(orbTop)],
    ['orbBottom', land(orbBottom)],
  ]

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.center,
        {
          backgroundColor: theme.background,
          opacity: leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        },
      ]}
    >
      <Animated.View
        style={{
          width: SIZE,
          height: SIZE * MARK_RATIO,
          transform: [{ scale: leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) }],
        }}
      >
        {pieces.map(([piece, style]) => (
          <Animated.View key={piece} style={[StyleSheet.absoluteFill, style]}>
            <MarkPieceView piece={piece} size={SIZE} color={theme.mark} />
          </Animated.View>
        ))}
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
})
