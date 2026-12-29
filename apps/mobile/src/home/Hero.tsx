import { router, type Href } from 'expo-router'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Mark } from '../Mark'
import { dollars } from '../money/amount'
import { Backdrop, BackdropLens } from '../ui/Backdrop'
import { Button } from '../ui/Button'
import { Glass, REAL_GLASS } from '../ui/Glass'
import { Icon, ICONS } from '../ui/Icon'
import { NIGHT } from '../ui/Scene'
import { Text } from '../ui/Text'
import { WalletName } from '../ui/WalletName'
import { useFlag } from '../useFlag'

import { Amount } from './Amount'

/** How far the page below rises over the picture. */
export const OVERLAP = 28

const ACTIONS: { label: string; d: string; href: Href }[] = [
  { label: 'Add', d: ICONS.add, href: '/receive' },
  { label: 'Send', d: ICONS.out, href: '/send' },
  { label: 'Swap', d: ICONS.swap, href: '/swap' },
  { label: 'More', d: ICONS.more, href: '/pay' },
]

/** The balance over the brand's picture, and what can be done with it. Dark in both themes. */
export function Hero({
  amount,
  empty,
  onRetry,
}: {
  amount: string | undefined
  /** Nothing to send or swap yet, so adding money is the one thing offered. */
  empty: boolean
  /** Given when the balance is an old one. */
  onRetry: (() => void) | undefined
}) {
  const insets = useSafeAreaInsets()
  const [hidden, setHidden] = useFlag('balance-hidden')
  // Until the choice has been read, the amount stays covered.
  const covered = hidden !== false
  const [pressed, setPressed] = useState(false)
  const hero = useRef<ViewInstance>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const picture = { hero, ...size }
  return (
    <View
      ref={hero}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }
      style={[styles.hero, { paddingTop: insets.top + 10 }]}
    >
      <Backdrop />
      <View style={styles.top}>
        <View pointerEvents="box-none" style={styles.name}>
          <WalletName />
        </View>
        <Mark size={38} color="#ffffff" />
        <View style={{ flex: 1 }} />
        <Round
          picture={picture}
          label={covered ? 'Show balance' : 'Hide balance'}
          d={covered ? ICONS.eye : ICONS.eyeOff}
          onPress={() => {
            setPressed(true)
            setHidden(!covered)
          }}
        />
        <Round
          picture={picture}
          label="Your account"
          d={ICONS.person}
          onPress={() => router.push('/account')}
        />
      </View>

      <View style={styles.middle}>
        {amount === undefined ? (
          <Text
            weight={600}
            color="#ffffff"
            accessibilityLabel="Balance unknown"
            style={styles.unknown}
          >
            –
          </Text>
        ) : (
          <Amount text={dollars(amount)} covered={covered} moving={pressed} />
        )}
        {onRetry === undefined ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="This balance may be old. Try again"
            hitSlop={10}
            onPress={onRetry}
            style={styles.stale}
          >
            <Text weight={500} color="#ffffff" style={styles.staleText}>
              May be out of date. Try again
            </Text>
          </Pressable>
        )}
      </View>

      {empty ? (
        <Button kind="light" label="Add money" onPress={() => router.push('/receive')} />
      ) : (
        <View style={styles.actions}>
          {ACTIONS.map(({ label, d, href }, i) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => router.push(href)}
              style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
            >
              <View style={[styles.disc, i === 0 ? styles.discFirst : null]}>
                {i === 0 ? null : <Lens size={DISC} picture={picture} />}
                <Icon d={d} size={23} color={i === 0 ? '#17181d' : '#ffffff'} />
              </View>
              <Text weight={500} color="#ffffff" maxFontSizeMultiplier={1.3} style={styles.label}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  )
}

interface Picture {
  hero: RefObject<ViewInstance | null>
  width: number
  height: number
}

/** A round piece of clear glass that bends the picture behind it. */
function Lens({ size, picture: { hero, width, height } }: { size: number; picture: Picture }) {
  const lens = useRef<ViewInstance>(null)
  const [at, setAt] = useState<{ x: number; y: number }>()
  // The picture's size changes with what is on it, and that moves the glass.
  useLayoutEffect(() => {
    if (hero.current === null || width === 0) return
    lens.current?.measureLayout(hero.current, (x, y) => setAt({ x, y }))
  }, [hero, width, height])
  return (
    <View ref={lens} pointerEvents="none" style={StyleSheet.absoluteFill}>
      {REAL_GLASS || at === undefined ? null : (
        <BackdropLens size={size} width={width} height={height} {...at} />
      )}
      <Glass dark radius={size / 2} />
    </View>
  )
}

function Round({
  label,
  d,
  picture,
  onPress,
}: {
  label: string
  d: string
  picture: Picture
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Lens size={ROUND} picture={picture} />
      <Icon d={d} size={20} color="#ffffff" />
    </Pressable>
  )
}

const DISC = 58
const ROUND = 42

const styles = StyleSheet.create({
  hero: {
    backgroundColor: NIGHT,
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingBottom: OVERLAP + 26,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  /** Centred on the screen, and clear of the two buttons on the right. */
  name: {
    position: 'absolute',
    left: 102,
    right: 102,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: {
    width: ROUND,
    height: ROUND,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: { alignItems: 'center', paddingTop: 52, paddingBottom: 44 },
  unknown: { fontSize: 58, lineHeight: 72 },
  stale: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  staleText: { fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 },
  action: { alignItems: 'center', gap: 8, minWidth: 64 },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discFirst: { backgroundColor: '#ffffff' },
  label: { fontSize: 13, lineHeight: 18 },
})
