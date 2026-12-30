import type { ReactNode } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { chainName, type Coin } from '../money/chains'
import { useTheme } from '../theme'

import { CoinOn } from './Coin'
import { Icon, ICONS } from './Icon'
import { Text } from './Text'

export const place = (coin: Coin) => `${coin.code} on ${chainName(coin.chain)}`

/** One side of a payment: a quiet label, an amount and its coin. */
export function Side({
  label,
  night = false,
  children,
}: {
  label: string
  night?: boolean
  children: ReactNode
}) {
  const theme = useTheme()
  return (
    <View style={[styles.side, night ? styles.sideTop : styles.sideBottom]}>
      <Text weight={500} color={night ? '#c3c5d0' : theme.muted} style={styles.label}>
        {label}
      </Text>
      {children}
    </View>
  )
}

export function Amount({
  night = false,
  quiet = false,
  children,
}: {
  night?: boolean
  quiet?: boolean
  children: string
}) {
  const theme = useTheme()
  return (
    <Text
      weight={600}
      color={night ? '#ffffff' : quiet ? theme.muted : theme.text}
      numberOfLines={1}
      adjustsFontSizeToFit
      maxFontSizeMultiplier={1.2}
      accessibilityLiveRegion="polite"
      style={styles.amount}
    >
      {children}
    </Text>
  )
}

/** The big amount, typed on the dark picture. */
export function AmountInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (next: string) => void
}) {
  return (
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      placeholder="0"
      placeholderTextColor="#9a9cab"
      selectionColor="#ffffff"
      maxLength={20}
      maxFontSizeMultiplier={1.2}
      style={[styles.amount, styles.input]}
    />
  )
}

/** A quiet line under the coin. Keeps its height when empty, so nothing jumps. */
export function Have({ children }: { children: string | undefined }) {
  return (
    <Text color="#c3c5d0" style={styles.have}>
      {children ?? ' '}
    </Text>
  )
}

/** The coin and its blockchain. A button when it can be changed. */
export function Picked({
  coin,
  night = false,
  onPress,
}: {
  coin: Coin
  night?: boolean
  onPress?: () => void
}) {
  const theme = useTheme()
  const text = night ? '#ffffff' : theme.text
  return (
    <Pressable
      accessibilityRole={onPress === undefined ? 'text' : 'button'}
      accessibilityLabel={onPress === undefined ? place(coin) : `${place(coin)}. Change`}
      disabled={onPress === undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.picked,
        {
          backgroundColor: night ? 'rgba(38,40,50,0.82)' : theme.surface,
          paddingRight: onPress === undefined ? 20 : 12,
          opacity: pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      <CoinOn coin={coin} size={36} />
      <View>
        <Text weight={600} color={text} maxFontSizeMultiplier={1.3} style={styles.code}>
          {coin.code}
        </Text>
        <Text
          color={night ? '#d9dae2' : theme.muted}
          maxFontSizeMultiplier={1.3}
          style={styles.chain}
        >
          {`on ${chainName(coin.chain)}`}
        </Text>
      </View>
      {onPress === undefined ? null : (
        <View
          style={[
            styles.turned,
            { backgroundColor: night ? 'rgba(255,255,255,0.14)' : theme.background },
          ]}
        >
          <Icon d={ICONS.chevron} size={13} color={text} />
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  side: { alignItems: 'center', gap: 6 },
  sideTop: { paddingTop: 18, paddingBottom: 14 },
  sideBottom: { paddingTop: 22, paddingBottom: 8 },
  label: { fontSize: 14, lineHeight: 20 },
  amount: {
    fontSize: 50,
    lineHeight: 62,
    letterSpacing: -1.6,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  input: {
    alignSelf: 'stretch',
    height: 66,
    padding: 0,
    color: '#ffffff',
    fontFamily: 'Inter_600SemiBold',
  },
  have: { fontSize: 13, lineHeight: 18 },
  picked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 56,
    borderRadius: 28,
    paddingLeft: 10,
    paddingVertical: 8,
  },
  code: { fontSize: 17, lineHeight: 21, letterSpacing: -0.2 },
  chain: { fontSize: 12, lineHeight: 16 },
  turned: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
    transform: [{ rotate: '90deg' }],
  },
})
