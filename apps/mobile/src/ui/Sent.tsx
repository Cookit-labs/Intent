import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Animated,
  Easing,
  Image,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg'

import plinth from '../../assets/sent/plinth.webp'
import { useTheme } from '../theme'
import { useReducedMotion } from '../useReducedMotion'
import type { SendSounds } from '../useSendSounds'

import { Coin3d } from './Coin3d'
import { Icon, ICONS } from './Icon'
import { NIGHT } from './Scene'
import { SentReceipt, type Receipt } from './SentReceipt'

/** How far the receipt rises over the picture. */
const OVERLAP = 28
/** The picture's height, the coin's size and where it stands, for a picture one wide. */
const TALL = 1080 / 1290
const COIN = 0.32
const STANDS = 0.695 * TALL
/** The plinth is seen from above, so a circle on it is this much flatter than wide. */
const FLAT = 0.46
/** In half turns, so it stops facing you. */
const SPINS = 3
const LANDS_MS = 620

interface Props extends Receipt {
  sounds: SendSounds
}

/** The payment went through: the coin lands on its plinth, and the receipt comes up below. */
export function Sent({ sounds, ...receipt }: Props) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const still = useReducedMotion()
  const { width, height } = useWindowDimensions()
  useEffect(() => sounds.sent(), [sounds])

  const tall = width * TALL
  const above = width * (STANDS - COIN)
  // A short phone loses some of the dark above the coin, so the receipt fits.
  const cut = Math.max(0, Math.min(above - insets.top - 16, tall - height * 0.38))
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <ScrollView
        bounces={false}
        // The sheet for saving them has a keyboard, and its buttons must take the first tap.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scroll}
      >
        <View style={{ height: tall - cut, overflow: 'hidden' }}>
          <View style={{ height: tall, marginTop: -cut }}>
            <Image source={plinth} accessible={false} style={{ width, height: tall }} />
            {still === undefined ? null : (
              <Landing asset={receipt.asset} still={still} width={width} />
            )}
          </View>
        </View>
        {still === undefined ? null : (
          <Rise still={still}>
            <View
              style={[
                styles.page,
                { backgroundColor: theme.surface, paddingBottom: insets.bottom + 20 },
              ]}
            >
              <SentReceipt {...receipt} onDone={() => router.dismissTo('/home')} />
            </View>
          </Rise>
        )}
      </ScrollView>
    </View>
  )
}

/** Loads the big pictures ahead of time, unseen, so they are there the moment it goes through. */
export function SentSoon({ asset }: { asset: string }) {
  const { width } = useWindowDimensions()
  const [rest] = useState(() => new Animated.Value(0))
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.soon}
    >
      <Image source={plinth} style={{ width, height: width * TALL }} />
      <Coin3d code={asset} size={Math.round(width * COIN)} turn={rest} />
    </View>
  )
}

function Rise({ still, children }: { still: boolean; children: ReactNode }) {
  const up = useRef(new Animated.Value(still ? 1 : 0)).current
  useEffect(() => {
    if (still) {
      up.setValue(1)
      return
    }
    const animation = Animated.timing(up, {
      toValue: 1,
      duration: 620,
      delay: 260,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [still, up])
  return (
    <Animated.View
      style={[
        styles.rise,
        {
          transform: [
            { translateY: up.interpolate({ inputRange: [0, 1], outputRange: [560, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  )
}

/** The coin spins down onto the plinth, its shadow closes in, and one ripple crosses the steps. */
function Landing({ asset, still, width }: { asset: string; still: boolean; width: number }) {
  const rest = still ? 1 : 0
  const drop = useRef(new Animated.Value(rest)).current
  const spin = useRef(new Animated.Value(0)).current
  const tick = useRef(new Animated.Value(rest)).current
  const ripple = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (still) {
      drop.setValue(1)
      tick.setValue(1)
      return
    }
    const animation = Animated.parallel([
      Animated.timing(drop, {
        toValue: 1,
        duration: LANDS_MS,
        easing: Easing.bezier(0.3, 0, 0.3, 1),
        useNativeDriver: true,
      }),
      Animated.timing(spin, {
        toValue: SPINS,
        duration: 1700,
        easing: Easing.bezier(0.2, 0.7, 0.2, 1),
        useNativeDriver: true,
      }),
      Animated.timing(ripple, {
        toValue: 1,
        delay: LANDS_MS - 60,
        duration: 1500,
        easing: Easing.bezier(0.2, 0.6, 0.4, 1),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(LANDS_MS + 420),
        Animated.spring(tick, { toValue: 1, damping: 13, stiffness: 230, useNativeDriver: true }),
      ]),
    ])
    animation.start()
    return () => animation.stop()
  }, [still, drop, spin, tick, ripple])

  const size = Math.round(width * COIN)
  const ground = width * STANDS
  const shade = size * 1.1
  const wave = width * 0.84
  const near = drop.interpolate({ inputRange: [0, 1], outputRange: [1.5, 1] })
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {still ? null : (
        <Animated.View
          style={[
            styles.wave,
            {
              width: wave,
              height: wave,
              borderRadius: wave / 2,
              left: (width - wave) / 2,
              top: ground + 4 - wave / 2,
              opacity: ripple.interpolate({
                inputRange: [0, 0.06, 1],
                outputRange: [0, 0.5, 0],
              }),
              transform: [
                { scaleY: FLAT },
                { scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.08] }) },
              ],
            },
          ]}
        />
      )}
      <Animated.View
        style={{
          position: 'absolute',
          left: (width - shade) / 2,
          top: ground - shade * 0.13,
          opacity: drop,
          transform: [{ scale: near }],
        }}
      >
        <Svg width={shade} height={shade * 0.26}>
          <Defs>
            <RadialGradient id="contact" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#000000" stopOpacity={0.85} />
              <Stop offset="0.45" stopColor="#000000" stopOpacity={0.45} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse
            cx={shade / 2}
            cy={shade * 0.13}
            rx={shade / 2}
            ry={shade * 0.13}
            fill="url(#contact)"
          />
        </Svg>
      </Animated.View>
      <Animated.View
        style={{
          position: 'absolute',
          left: (width - size) / 2,
          top: ground - size * 0.975,
          opacity: drop.interpolate({
            inputRange: [0, 0.25],
            outputRange: [0, 1],
            extrapolate: 'clamp',
          }),
          transform: [
            {
              translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-size * 0.7, 0] }),
            },
          ],
        }}
      >
        <Coin3d code={asset} size={size} turn={spin} />
        <Animated.View
          style={[
            styles.tick,
            {
              opacity: tick.interpolate({
                inputRange: [0, 0.3],
                outputRange: [0, 1],
                extrapolate: 'clamp',
              }),
              transform: [{ scale: tick }],
            },
          ]}
        >
          <Icon d={ICONS.check} size={19} color="#17181d" />
        </Animated.View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  soon: { position: 'absolute', opacity: 0 },
  root: { flex: 1, backgroundColor: NIGHT },
  scroll: { flexGrow: 1 },
  rise: { flexGrow: 1, marginTop: -OVERLAP },
  page: {
    flexGrow: 1,
    borderTopLeftRadius: OVERLAP,
    borderTopRightRadius: OVERLAP,
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  wave: { position: 'absolute', borderWidth: 1.5, borderColor: '#c9cbf5' },
  tick: {
    position: 'absolute',
    right: -2,
    bottom: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
})
