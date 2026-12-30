import { useEffect, useRef } from 'react'
import { Animated, Easing, Pressable, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Path } from 'react-native-svg'

import { useReducedMotion } from '../useReducedMotion'

import { useFaceRequest, type FaceRequest } from '.'

const TINT = '#c9cbf5'
const SIZE = 156
const GLYPH = 84

/** A pretend face unlock, shaped like the iPhone's. It looks at nothing and checks nothing. */
export function FaceUnlock() {
  const request = useFaceRequest()
  const still = useReducedMotion()
  if (request === undefined || still === undefined) return null
  return <Panel request={request} still={still} />
}

function Panel({ request, still }: { request: FaceRequest; still: boolean }) {
  const insets = useSafeAreaInsets()
  const open = useRef(new Animated.Value(0)).current
  const scan = useRef(new Animated.Value(0)).current
  const tick = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const to = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, {
        toValue,
        duration,
        easing: Easing.bezier(0.3, 0, 0.1, 1),
        useNativeDriver: true,
      })
    const animation = Animated.sequence([
      to(open, 1, 320),
      Animated.delay(280),
      to(scan, 1, 950),
      to(tick, 1, 260),
      Animated.delay(420),
      to(open, 0, 220),
    ])
    animation.start(({ finished }) => {
      if (finished) request.done()
    })
    return () => animation.stop()
  }, [open, scan, tick, request])

  // The face gives way to a turning ring, and the ring to a tick.
  const face = scan.interpolate({
    inputRange: [0, 0.25],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  })
  const ring = Animated.multiply(
    scan.interpolate({ inputRange: [0.1, 0.3], outputRange: [0, 1], extrapolate: 'clamp' }),
    tick.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' })
  )
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Checking your face, simulated. Tap to cancel"
      onPress={request.cancel}
      style={StyleSheet.absoluteFill}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, { opacity: open }]} />
      <Animated.View
        style={[
          styles.panel,
          {
            top: insets.top + 8,
            opacity: open.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1] }),
            transform: still
              ? []
              : [
                  {
                    translateY: open.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-SIZE / 2, 0],
                    }),
                  },
                  { scale: open.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) },
                ],
          },
        ]}
      >
        <Animated.View style={[styles.layer, { opacity: face }]}>
          <Glyph d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16M8.7 9v1.3M15.3 9v1.3M12.3 9v3.6h-.9M9 15.2c1.7 1.4 4.3 1.4 6 0" />
        </Animated.View>
        <Animated.View
          style={[
            styles.layer,
            {
              opacity: ring,
              transform: still
                ? []
                : [
                    {
                      rotate: scan.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0deg', '540deg'],
                      }),
                    },
                  ],
            },
          ]}
        >
          <Svg width={GLYPH} height={GLYPH} viewBox="0 0 24 24" fill="none">
            <Circle cx={12} cy={12} r={9} stroke={TINT} strokeWidth={1.2} strokeOpacity={0.25} />
            <Path
              d="M12 3a9 9 0 0 1 9 9M12 21a9 9 0 0 1-9-9"
              stroke={TINT}
              strokeWidth={1.2}
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[
            styles.layer,
            {
              opacity: tick,
              transform: still
                ? []
                : [{ scale: tick.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
            },
          ]}
        >
          <Glyph d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM8 12.3l2.8 2.8L16 9.6" />
        </Animated.View>
      </Animated.View>
    </Pressable>
  )
}

function Glyph({ d }: { d: string }) {
  return (
    <Svg width={GLYPH} height={GLYPH} viewBox="0 0 24 24" fill="none">
      <Path d={d} stroke={TINT} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  )
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.35)' },
  panel: {
    position: 'absolute',
    alignSelf: 'center',
    width: SIZE,
    height: SIZE,
    borderRadius: 42,
    backgroundColor: '#000000',
  },
  layer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
