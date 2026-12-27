import { StatusBar } from 'expo-status-bar'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
  type ImageSourcePropType,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import approve from '../../assets/onboarding/approve.webp'
import askEmpty from '../../assets/onboarding/ask-empty.webp'
import ask from '../../assets/onboarding/ask.webp'
import pathsOpen from '../../assets/onboarding/paths-open.webp'
import paths from '../../assets/onboarding/paths.webp'
import portrait from '../../assets/onboarding/portrait.webp'
import { dark } from '../theme'
import { Icon, ICONS } from '../ui/Icon'
import { Text } from '../ui/Text'
import { useReducedMotion } from '../useReducedMotion'

/** The colour every picture falls into, and the first frame before one has loaded. */
const NIGHT = '#060709'

/** How far above the words the shade starts. */
const EDGE = 110

const easeOut = Easing.out((t) => t * t)
const easeInOut = Easing.inOut((t) => t * t)

interface StoryScreen {
  title: string
  body: string
  /** How long it stays before moving on by itself. */
  ms: number
  picture: ImageSourcePropType
  /** The same picture a moment earlier. It turns into `picture` while the person looks. */
  before?: ImageSourcePropType
}

const SCREENS: [StoryScreen, ...StoryScreen[]] = [
  {
    title: 'A new intelligence for your money.',
    body: 'Meet Intent. A smarter way to manage, move and interact with your money. Simply tell it what you want done.',
    ms: 7000,
    picture: portrait,
  },
  {
    title: 'Just say\nwhat you need.',
    body: 'Move beyond complicated menus. Tell Intent what you want to do, using your own words.',
    ms: 8000,
    picture: ask,
    before: askEmpty,
  },
  {
    title: 'Intelligence working behind the scenes.',
    body: 'Intent evaluates possible ways to fulfil your request and presents a proposed execution strategy.',
    ms: 9500,
    picture: paths,
    before: pathsOpen,
  },
  {
    title: 'Nothing moves\nwithout you.',
    body: "Review the details and approve an action when you're ready. Your money. Your decision.",
    ms: 8000,
    picture: approve,
  },
]

/**
 * The introduction, before any account exists. It moves on by itself until the person touches it,
 * and never does with a screen reader or reduced motion on.
 */
export function Story({ onDone }: { onDone: (how: 'finished' | 'skipped') => void }) {
  const insets = useSafeAreaInsets()
  const still = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [auto, setAuto] = useState(true)
  // The tallest of the four texts, which the shade has to reach on a short phone or with large type.
  const [copyHeight, setCopyHeight] = useState(0)
  const last = index === SCREENS.length - 1

  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(
      (on) => {
        if (on) setAuto(false)
      },
      () => undefined
    )
  }, [])

  useEffect(() => {
    if (!auto || still !== false || last) return
    const timer = setTimeout(() => setIndex(index + 1), SCREENS[index]?.ms)
    return () => clearTimeout(timer)
  }, [auto, still, last, index])

  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy),
      onPanResponderRelease: (_, { dx }) => {
        if (Math.abs(dx) < 40) return
        setIndex((now) => Math.min(SCREENS.length - 1, Math.max(0, now + (dx < 0 ? 1 : -1))))
      },
    })
  ).current

  return (
    <View style={styles.root} onTouchStart={() => setAuto(false)} {...swipe.panHandlers}>
      <StatusBar style="light" />
      {SCREENS.map(({ title, picture, before }, i) => (
        <Fade key={title} shown={i === index} still={still}>
          <Picture picture={picture} before={before} shown={i === index} still={still} />
        </Fade>
      ))}
      <Shade copyHeight={copyHeight} />

      {SCREENS.map(({ title, body }, i) => (
        <Fade key={title} shown={i === index} still={still} rise>
          <View
            onLayout={({ nativeEvent }) => {
              const { height } = nativeEvent.layout
              setCopyHeight((tallest) => Math.max(tallest, height))
            }}
            style={[styles.copy, { paddingBottom: insets.bottom + 116 }]}
          >
            <Text
              accessibilityRole="header"
              weight={500}
              color="#ffffff"
              maxFontSizeMultiplier={1.3}
              style={styles.title}
            >
              {title}
            </Text>
            <Text color="#c3c4ca" maxFontSizeMultiplier={1.4} style={styles.body}>
              {body}
            </Text>
          </View>
        </Fade>
      ))}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Skip introduction"
        hitSlop={12}
        onPress={() => onDone('skipped')}
        style={[styles.skip, { top: insets.top + 12 }]}
      >
        <Text weight={500} color="#ffffff" style={styles.skipText}>
          Skip
        </Text>
      </Pressable>

      <View style={[styles.controls, { bottom: insets.bottom + 28 }]}>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`Screen ${index + 1} of ${SCREENS.length}`}
          style={styles.dots}
        >
          {SCREENS.map(({ title }, i) => (
            <View key={title} style={[styles.dot, i === index ? styles.dotOn : null]} />
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={last ? 'Try it with a sample account' : 'Next'}
          onPress={() => (last ? onDone('finished') : setIndex(index + 1))}
          style={({ pressed }) => [styles.next, { opacity: pressed ? 0.8 : 1 }]}
        >
          {last ? (
            <Text weight={600} color="#17181d" style={styles.nextText}>
              Try it
            </Text>
          ) : (
            <Icon d={ICONS.send} color="#17181d" />
          )}
        </Pressable>
      </View>
    </View>
  )
}

/** One layer of the crossfade. Every layer stays mounted, so a picture is loaded before it's needed. */
function Fade({
  shown,
  still,
  rise = false,
  children,
}: {
  shown: boolean
  still: boolean | undefined
  rise?: boolean
  children: ReactNode
}) {
  const value = useRef(new Animated.Value(0)).current
  useEffect(() => {
    const animation = Animated.timing(value, {
      toValue: shown ? 1 : 0,
      duration: still === true || (rise && !shown) ? 150 : shown ? 400 : 280,
      // Two headlines are never on screen together: the old one is gone before the next starts.
      delay: rise && shown ? 150 : 0,
      easing: easeOut,
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [value, shown, still, rise])
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      style={[
        StyleSheet.absoluteFill,
        {
          opacity: value,
          transform: [
            {
              translateY:
                rise && still === false
                  ? value.interpolate({ inputRange: [0, 1], outputRange: [14, 0] })
                  : 0,
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  )
}

/**
 * One full-screen picture. It drifts closer by a few percent, slowly enough that nobody sees it
 * start, and one with a `before` begins there.
 */
function Picture({
  picture,
  before,
  shown,
  still,
}: {
  picture: ImageSourcePropType
  before: ImageSourcePropType | undefined
  shown: boolean
  still: boolean | undefined
}) {
  const drift = useRef(new Animated.Value(0)).current
  const early = useRef(new Animated.Value(before === undefined ? 0 : 1)).current
  useEffect(() => {
    if (!shown || still === undefined) return
    if (still) {
      early.setValue(0)
      return
    }
    drift.setValue(0)
    early.setValue(before === undefined ? 0 : 1)
    const animation = Animated.parallel([
      Animated.timing(drift, {
        toValue: 1,
        duration: 10_000,
        easing: easeOut,
        useNativeDriver: true,
      }),
      Animated.timing(early, {
        toValue: 0,
        delay: 1900,
        duration: 1100,
        easing: easeInOut,
        useNativeDriver: true,
      }),
    ])
    animation.start()
    return () => animation.stop()
  }, [drift, early, before, shown, still])
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          transform: [{ scale: drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }],
        },
      ]}
    >
      <Animated.Image source={picture} resizeMode="cover" accessible={false} style={styles.fill} />
      {before === undefined ? null : (
        <Animated.Image
          source={before}
          resizeMode="cover"
          accessible={false}
          style={[StyleSheet.absoluteFill, styles.fill, { opacity: early }]}
        />
      )}
    </Animated.View>
  )
}

/** Darkens only the parts the words and the skip button sit on. */
function Shade({ copyHeight }: { copyHeight: number }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg style={styles.shadeTop} width="100%" height={150}>
        <Defs>
          <LinearGradient id="top" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={NIGHT} stopOpacity={0.8} />
            <Stop offset="0.42" stopColor={NIGHT} stopOpacity={0.62} />
            <Stop offset="1" stopColor={NIGHT} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#top)" />
      </Svg>
      <View style={[styles.shadeBottom, { height: copyHeight }]} />
      <Svg style={[styles.shadeEdge, { bottom: copyHeight }]} width="100%" height={EDGE}>
        <Defs>
          <LinearGradient id="edge" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={NIGHT} stopOpacity={0} />
            <Stop offset="1" stopColor={NIGHT} stopOpacity={0.9} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#edge)" />
      </Svg>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  shadeTop: { position: 'absolute', top: 0 },
  shadeEdge: { position: 'absolute' },
  shadeBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: NIGHT,
    opacity: 0.9,
  },
  copy: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 16,
    paddingHorizontal: 28,
    gap: 12,
  },
  title: { fontSize: 33, lineHeight: 39, letterSpacing: -0.8 },
  body: { fontSize: 16, lineHeight: 24 },
  skip: { position: 'absolute', right: 24, minHeight: 44, justifyContent: 'center' },
  skipText: { fontSize: 15 },
  controls: {
    position: 'absolute',
    left: 28,
    right: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: dark.muted, opacity: 0.5 },
  dotOn: { width: 24, backgroundColor: '#ffffff', opacity: 1 },
  next: {
    width: 104,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextText: { fontSize: 16 },
})
