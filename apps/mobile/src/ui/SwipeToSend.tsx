import { useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, PanResponder, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'
import { useReducedMotion } from '../useReducedMotion'

import { Coin3d } from './Coin3d'
import { Icon, ICONS } from './Icon'
import { Text } from './Text'

export type SwipePhase = 'idle' | 'asked' | 'sending' | 'sent'

interface Props {
  /** The amount, such as "50 USDC". */
  label: string
  /** In place of "send", such as "get". */
  verb?: 'send' | 'get'
  /** The code of the coin that spins along the slide. */
  coin: string
  phase: SwipePhase
  disabled?: boolean
  /** The coin has reached the end. */
  onLand: () => void
  onSwipe: () => void
}

const HEIGHT = 68
const KNOB = 56
const GAP = (HEIGHT - KNOB) / 2
/** How far along the coin must be let go for it to count. */
const ENOUGH = 0.85

/** The coins in flight. The near ones are bigger, clearer and faster; `speed` is crossings a second. */
const FLIGHT = [
  { size: 40, lane: -19, start: 0, speed: 0.72, tilt: -24, turns: 2, opacity: 1 },
  { size: 24, lane: 20, start: 0.06, speed: 0.5, tilt: 40, turns: 3, opacity: 0.55 },
  { size: 32, lane: 20, start: 0.24, speed: 0.64, tilt: 16, turns: 2, opacity: 0.9 },
  { size: 22, lane: -22, start: 0.2, speed: 0.46, tilt: -50, turns: 3, opacity: 0.45 },
  { size: 42, lane: 18, start: 0.5, speed: 0.76, tilt: 30, turns: 1, opacity: 1 },
  { size: 26, lane: -18, start: 0.42, speed: 0.54, tilt: 10, turns: 2, opacity: 0.65 },
  { size: 30, lane: 19, start: 0.62, speed: 0.6, tilt: -36, turns: 3, opacity: 0.8 },
  { size: 23, lane: -23, start: 0.6, speed: 0.48, tilt: 55, turns: 2, opacity: 0.5 },
  { size: 35, lane: -20, start: 0.86, speed: 0.68, tilt: -12, turns: 2, opacity: 0.95 },
]
/** Twice as long as a payment request waits for an answer. */
const FLIGHT_S = 90

const TRAIL = [
  { behind: 0.15, scale: 0.78, opacity: 0.5 },
  { behind: 0.29, scale: 0.6, opacity: 0.34 },
  { behind: 0.42, scale: 0.44, opacity: 0.2 },
]

/** Spin the coin to the far end to send it. The money then streams along the slide until it is sent. */
export function SwipeToSend({
  label,
  verb = 'send',
  coin,
  phase,
  disabled = false,
  onLand,
  onSwipe,
}: Props) {
  const theme = useTheme()
  const still = useReducedMotion() !== false
  const sending = `${verb === 'get' ? 'Getting' : 'Sending'} ${label}`
  const said = {
    asked: "Confirm it's you",
    sending,
    sent: verb === 'get' ? 'On its way' : 'Sent',
  }
  const message = phase === 'idle' ? '' : said[phase]
  const [width, setWidth] = useState(0)
  const idle = phase === 'idle'
  const travel = Math.max(0, width - KNOB - GAP * 2)

  const along = useRef(new Animated.Value(idle ? 0 : 1)).current
  const words = useRef(new Animated.Value(idle ? 0 : 1)).current
  const tick = useRef(new Animated.Value(0)).current

  const latest = useRef({ travel, still, ready: false, onLand, onSwipe })
  useEffect(() => {
    latest.current = { travel, still, ready: idle && !disabled && travel > 0, onLand, onSwipe }
  })

  const [slide] = useState(() => {
    let from = 0
    let at = 0
    const roll = (toValue: number, then?: () => void) =>
      (latest.current.still
        ? Animated.timing(along, { toValue, duration: 120, useNativeDriver: true })
        : Animated.spring(along, {
            toValue,
            speed: 18,
            bounciness: toValue === 0 ? 5 : 0,
            useNativeDriver: true,
          })
      ).start(({ finished }) => {
        if (finished) then?.()
      })
    const land = () => {
      // Once only: a second activation must not ask twice.
      latest.current.ready = false
      roll(1)
      latest.current.onLand()
      latest.current.onSwipe()
    }
    const pan = PanResponder.create({
      onStartShouldSetPanResponder: () => latest.current.ready,
      onMoveShouldSetPanResponder: () => latest.current.ready,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        from = 0
        at = 0
        // It may be caught on its way back.
        along.stopAnimation((value) => {
          from = value
          at = value
        })
      },
      onPanResponderMove: (_event, { dx }) => {
        at = Math.min(1, Math.max(0, from + dx / Math.max(1, latest.current.travel)))
        along.setValue(at)
      },
      onPanResponderRelease: () => {
        if (at >= ENOUGH && latest.current.ready) land()
        else roll(0)
      },
      onPanResponderTerminate: () => roll(0),
    })
    return { handlers: pan.panHandlers, roll, land }
  })

  const was = useRef(phase)
  useEffect(() => {
    const fresh = was.current === 'idle'
    if (was.current !== phase) {
      // It didn't go through, so the coin comes back.
      if (idle) slide.roll(0)
      was.current = phase
    }
    if (idle) {
      words.setValue(0)
      tick.setValue(0)
      return
    }
    AccessibilityInfo.announceForAccessibility(message)
    // Only the first words fade in. Fading each change would blink.
    if (fresh) words.setValue(0)
    const animations = [
      Animated.timing(words, { toValue: 1, duration: 260, useNativeDriver: true }),
      ...(phase === 'sent'
        ? [
            still
              ? Animated.timing(tick, { toValue: 1, duration: 120, useNativeDriver: true })
              : Animated.spring(tick, {
                  toValue: 1,
                  speed: 16,
                  bounciness: 9,
                  useNativeDriver: true,
                }),
          ]
        : []),
    ]
    const together = Animated.parallel(animations)
    together.start()
    return () => together.stop()
  }, [phase, idle, label, still, slide, words, tick])

  useEffect(() => () => along.stopAnimation(), [along])

  const moved = along.interpolate({ inputRange: [0, 1], outputRange: [0, travel] })
  const spin = useMemo(
    () => along.interpolate({ inputRange: [0, 1], outputRange: [0, still ? 0 : 3] }),
    [along, still]
  )

  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={idle ? `${verb === 'get' ? 'Get' : 'Send'} ${label}` : message}
      accessibilityHint={idle ? 'Asks for your passkey' : undefined}
      accessibilityState={{ busy: !idle && phase !== 'sent', disabled: disabled || !idle }}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => {
        if (latest.current.ready) slide.land()
      }}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      style={[
        styles.track,
        { backgroundColor: theme.dark ? '#26272f' : '#17181d', opacity: disabled ? 0.5 : 1 },
      ]}
    >
      {phase === 'sending' || phase === 'sent' ? (
        still || width === 0 ? null : (
          <Flight coin={coin} width={width} over={phase === 'sent'} />
        )
      ) : null}

      <Animated.View
        style={[
          styles.words,
          styles.wordsIdle,
          {
            opacity: along.interpolate({
              inputRange: [0, 0.5],
              outputRange: [1, 0],
              extrapolate: 'clamp',
            }),
          },
        ]}
      >
        <Text
          weight={600}
          color="#ffffff"
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.15}
          style={styles.label}
        >
          {`Swipe to ${verb} ${label}`}
        </Text>
        <Chevrons still={still || !idle} />
      </Animated.View>
      <Animated.View style={[styles.words, styles.wordsBusy, { opacity: words }]}>
        <Text
          weight={600}
          color="#ffffff"
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.15}
          style={[styles.label, styles.over]}
        >
          {message}
        </Text>
      </Animated.View>

      {still || !idle
        ? null
        : TRAIL.map(({ behind, scale, opacity }) => (
            <Animated.View
              key={behind}
              pointerEvents="none"
              style={[
                styles.knob,
                {
                  opacity: along.interpolate({
                    inputRange: [0, 0.15, 0.7, 1],
                    outputRange: [0, opacity, opacity, 0],
                    extrapolate: 'clamp',
                  }),
                  transform: [{ translateX: Animated.multiply(moved, 1 - behind) }, { scale }],
                },
              ]}
            >
              <Coin3d code={coin} size={KNOB} turn={spin} />
            </Animated.View>
          ))}

      <Animated.View
        {...slide.handlers}
        hitSlop={{ top: GAP, bottom: GAP, left: GAP, right: 14 }}
        style={[styles.knob, { transform: [{ translateX: moved }] }]}
      >
        <Coin3d code={coin} size={KNOB} turn={spin} />
        <Animated.View
          style={[
            styles.tick,
            {
              opacity: tick.interpolate({
                inputRange: [0, 0.3],
                outputRange: [0, 1],
                extrapolate: 'clamp',
              }),
              transform: [
                { scale: tick.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
              ],
            },
          ]}
        >
          <Icon d={ICONS.check} size={28} color={theme.accent} />
        </Animated.View>
      </Animated.View>
    </View>
  )
}

/** The coins on their way from the left edge into the knob. */
function Flight({ coin, width, over }: { coin: string; width: number; over: boolean }) {
  const clock = useRef(new Animated.Value(0)).current
  const shown = useRef(new Animated.Value(1)).current
  useEffect(() => {
    const animation = Animated.timing(clock, {
      toValue: FLIGHT_S,
      duration: FLIGHT_S * 1000,
      easing: (at) => at,
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [clock])
  useEffect(() => {
    if (!over) return
    const animation = Animated.timing(shown, { toValue: 0, duration: 220, useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [over, shown])

  const coins = useMemo(
    () =>
      FLIGHT.map(({ size, lane, start, speed, tilt, turns, opacity }) => {
        const way = Animated.modulo(Animated.subtract(Animated.multiply(clock, speed), start), 1)
        const left = -size
        const right = width - GAP - KNOB / 2 - size / 2
        return {
          size,
          style: {
            // Not before its turn, or it would appear halfway along.
            opacity: clock.interpolate({
              inputRange: [start / speed, start / speed + 0.01],
              outputRange: [0, opacity],
              extrapolate: 'clamp',
            }),
            transform: [
              {
                translateX: way.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: [left, left + (right - left) * 0.42, right],
                }),
              },
              {
                translateY: way.interpolate({
                  inputRange: [0, 0.7, 1],
                  outputRange: [lane, lane * 0.8, 0],
                }),
              },
              {
                rotate: way.interpolate({
                  inputRange: [0, 1],
                  outputRange: [`${tilt}deg`, `${tilt + 110}deg`],
                }),
              },
              {
                scale: way.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0.6] }),
              },
            ],
          },
          turn: Animated.multiply(way, turns),
        }
      }),
    [clock, width]
  )

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: shown }]}>
      {coins.map(({ size, style, turn }, i) => (
        <Animated.View key={i} style={[styles.flying, { top: (HEIGHT - size) / 2 }, style]}>
          <Coin3d code={coin} size={size} turn={turn} />
        </Animated.View>
      ))}
    </Animated.View>
  )
}

function Chevrons({ still }: { still: boolean }) {
  const shine = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (still) {
      shine.setValue(0)
      return
    }
    const animation = Animated.loop(
      Animated.timing(shine, {
        toValue: 1,
        duration: 1900,
        easing: (at) => at,
        useNativeDriver: true,
      })
    )
    animation.start()
    return () => animation.stop()
  }, [still, shine])
  return (
    <View style={styles.chevrons}>
      {[0, 1, 2].map((i) => {
        const peak = 0.3 + i * 0.13
        return (
          <Animated.View
            key={i}
            style={{
              marginLeft: i === 0 ? 0 : -6,
              opacity: shine.interpolate({
                inputRange: [0, peak - 0.22, peak, peak + 0.22, 1],
                outputRange: [0.35, 0.35, 0.95, 0.35, 0.35],
              }),
            }}
          >
            <Icon d={ICONS.chevron} size={14} color="#ffffff" />
          </Animated.View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  track: { height: HEIGHT, borderRadius: HEIGHT / 2, overflow: 'hidden' },
  words: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  wordsIdle: { left: HEIGHT + 6, right: 18 },
  wordsBusy: { left: 20, right: HEIGHT + 6 },
  label: { flexShrink: 1, fontSize: 16, lineHeight: 22 },
  // Keeps the words readable while coins pass behind them.
  over: { textShadowColor: '#17181d', textShadowRadius: 8 },
  chevrons: { flexDirection: 'row' },
  knob: {
    position: 'absolute',
    top: GAP,
    left: GAP,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tick: {
    ...StyleSheet.absoluteFill,
    borderRadius: KNOB / 2,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flying: { position: 'absolute', left: 0 },
})
