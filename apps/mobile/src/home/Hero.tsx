import { router, type Href } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Mark } from '../Mark'
import { dollars } from '../money/amount'
import { Backdrop } from '../ui/Backdrop'
import { Button } from '../ui/Button'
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
  return (
    <View style={[styles.hero, { paddingTop: insets.top + 10 }]}>
      <Backdrop />
      <View style={styles.top}>
        <View pointerEvents="box-none" style={styles.name}>
          <WalletName />
        </View>
        <Mark size={38} color="#ffffff" />
        <View style={{ flex: 1 }} />
        <Round
          label={covered ? 'Show balance' : 'Hide balance'}
          d={covered ? ICONS.eye : ICONS.eyeOff}
          onPress={() => {
            setPressed(true)
            setHidden(!covered)
          }}
        />
        <Round label="Your account" d={ICONS.person} onPress={() => router.push('/account')} />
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

function Round({ label, d, onPress }: { label: string; d: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon d={d} size={20} color="#ffffff" />
    </Pressable>
  )
}

const DISC = 'rgba(255,255,255,0.16)'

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
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: DISC,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: { alignItems: 'center', paddingTop: 52, paddingBottom: 44 },
  unknown: { fontSize: 58, lineHeight: 72 },
  stale: { backgroundColor: DISC, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 7 },
  staleText: { fontSize: 13, lineHeight: 18 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 },
  action: { alignItems: 'center', gap: 8, minWidth: 64 },
  disc: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: DISC,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discFirst: { backgroundColor: '#ffffff' },
  label: { fontSize: 13, lineHeight: 18 },
})
