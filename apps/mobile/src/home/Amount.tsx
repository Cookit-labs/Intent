import { useLayoutEffect, useRef, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'

import { Text } from '../ui/Text'
import { useReducedMotion } from '../useReducedMotion'

import { covering, uncovering } from './scramble'

const LENGTH_MS = 850
const FRAME_MS = 45
const SIZE = 58
/** A digit's width against its height, in this typeface. */
const DIGIT = 0.65

/** The balance. Covering it counts the digits away into asterisks, and back. */
export function Amount({
  text,
  covered,
  moving,
}: {
  text: string
  covered: boolean
  /** Whether the person just pressed the eye. Opening the app doesn't play it. */
  moving: boolean
}) {
  const { width } = useWindowDimensions()
  const reduced = useReducedMotion()
  const [frame, setFrame] = useState<string>()
  const last = useRef(covered)
  // Before the screen is drawn, or the end would flash up first.
  useLayoutEffect(() => {
    if (last.current === covered) return
    last.current = covered
    if (!moving || reduced !== false) return
    const step = covered ? covering : uncovering
    const start = Date.now()
    setFrame(step(text, 0.01))
    const timer = setInterval(() => {
      const at = (Date.now() - start) / LENGTH_MS
      if (at >= 1) {
        clearInterval(timer)
        setFrame(undefined)
        return
      }
      setFrame(step(text, at))
    }, FRAME_MS)
    return () => {
      clearInterval(timer)
      setFrame(undefined)
    }
  }, [covered, moving, reduced, text])

  const shown = frame ?? (covered ? covering : uncovering)(text, 1)
  const size = Math.min(SIZE, (width - 48) / (Math.max(shown.length, 6) * DIGIT))
  const point = shown.lastIndexOf('.')
  return (
    <View
      accessible
      accessibilityLabel={covered ? 'Balance hidden' : text}
      style={[styles.row, { height: SIZE * 1.25 }]}
    >
      {[...shown].map((char, i) => {
        const cents = point !== -1 && i >= point
        const star = char === '*'
        const height = cents ? size * 0.55 : size
        return (
          <Text
            // A place in the number, not a thing that moves.
            key={i}
            weight={600}
            color={cents ? '#b9bbc8' : '#ffffff'}
            allowFontScaling={false}
            style={[
              styles.char,
              {
                fontSize: height,
                lineHeight: height * 1.25,
                letterSpacing: height * -0.03,
              },
              star && {
                width: size * DIGIT,
                // The asterisk sits at the top of its line in this typeface.
                transform: [{ translateY: size * 0.17 }],
              },
            ]}
          >
            {char}
          </Text>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
  char: { fontVariant: ['tabular-nums'], textAlign: 'center' },
})
