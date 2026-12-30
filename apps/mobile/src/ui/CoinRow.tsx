import { useMemo } from 'react'
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { chainName, coinName, type Coin } from '../money/chains'
import { moved, priced, type Point, type Price } from '../money/market'
import { useTheme } from '../theme'

import { CoinOn } from './Coin'
import { Icon, ICONS } from './Icon'
import { Text } from './Text'

const LINE = { width: 54, height: 26 }

interface Props {
  coin: Coin
  chosen: boolean
  price: Price | undefined
  /** What the person has of it, when that is known. */
  have: string | undefined
  /** How `have` is read aloud. */
  haveSaid?: string | undefined
  first: boolean
  onPress: () => void
}

/** One coin to pick: what it is, what it costs, and how its week went. */
export function CoinRow({ coin, chosen, price, have, haveSaid = have, first, onPress }: Props) {
  const theme = useTheme()
  const { width, fontScale } = useWindowDimensions()
  const name = coinName(coin.code)
  // The line goes first when there isn't room for everything.
  const roomy = width / fontScale >= 340
  const said = [
    name === undefined ? coin.code : `${coin.code}, ${name}`,
    `on ${chainName(coin.chain)}`,
    have === undefined ? undefined : `you have ${haveSaid}`,
    have !== undefined || price === undefined
      ? undefined
      : `${priced(price.now)}, ${moved(price.change)} today`,
  ]
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={said.filter((part) => part !== undefined).join(', ')}
      accessibilityState={{ checked: chosen }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        first ? null : { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <CoinOn coin={coin} size={44} />
      <View style={styles.name}>
        <View style={styles.code}>
          <Text weight={600} numberOfLines={1} style={styles.title}>
            {coin.code}
          </Text>
          {chosen ? (
            <View style={[styles.check, { backgroundColor: theme.accent }]}>
              <Icon d={ICONS.check} size={11} color={theme.onAccent} />
            </View>
          ) : null}
        </View>
        <Text color={theme.muted} numberOfLines={1} style={styles.detail}>
          {name ?? `on ${chainName(coin.chain)}`}
        </Text>
      </View>
      {have !== undefined ? (
        <View style={styles.end}>
          <Text weight={600} numberOfLines={1} style={styles.title}>
            {have}
          </Text>
          <Text color={theme.muted} style={styles.detail}>
            You have
          </Text>
        </View>
      ) : price === undefined ? null : (
        <>
          {roomy && price.week.length > 1 ? <Week points={price.week} /> : null}
          <View style={styles.end}>
            <Text weight={600} numberOfLines={1} style={styles.title}>
              {priced(price.now)}
            </Text>
            <Text
              weight={500}
              color={price.change < 0 ? theme.down : theme.up}
              style={styles.detail}
            >
              {moved(price.change)}
            </Text>
          </View>
        </>
      )}
    </Pressable>
  )
}

/** The last seven days in one small line. */
function Week({ points }: { points: Point[] }) {
  const theme = useTheme()
  const d = useMemo(() => {
    // Every fourth hour is plenty at this size. Counted from the end, so it finishes on the price now.
    const prices = points
      .filter((_, i) => (points.length - 1 - i) % 4 === 0)
      .map(({ price }) => price)
    const low = Math.min(...prices)
    const span = Math.max(...prices) - low || 1
    return prices
      .map((price, i) => {
        const x = 1 + (i / Math.max(1, prices.length - 1)) * (LINE.width - 2)
        const y = 2 + (1 - (price - low) / span) * (LINE.height - 4)
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
      })
      .join(' ')
  }, [points])
  return (
    <Svg width={LINE.width} height={LINE.height}>
      <Path d={d} fill="none" stroke={theme.line} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, paddingVertical: 10 },
  name: { flex: 1, gap: 1 },
  code: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { flexShrink: 1, fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'] },
  detail: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  check: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  end: { alignItems: 'flex-end', minWidth: 74, gap: 1 },
})
