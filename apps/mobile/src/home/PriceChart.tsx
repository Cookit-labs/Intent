import { useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'

import {
  loadMonth,
  moved,
  priced,
  RANGES,
  type Listed,
  type Point,
  type Price,
  type Range,
} from '../money/market'
import { useTheme } from '../theme'
import { Card } from '../ui/Card'
import { Coin } from '../ui/Coin'
import { Text } from '../ui/Text'

const HEIGHT = 132
const PAD = 8
/** Room at the end for the dot. */
const DOT = 8
const OVER: Record<Range, string> = { '1D': 'today', '1W': 'this week', '1M': 'this month' }

/** Hours in a day, and the price now. */
const DAY = 25

interface Props {
  coin: Listed
  price: Price | undefined
  /** Still asking. Otherwise a missing price means it couldn't be read. */
  waiting: boolean
  onRetry: () => void
}

/** What a coin trades at. Hold and slide along the line to read a moment. */
export function PriceChart({ coin, price, waiting, onRetry }: Props) {
  const theme = useTheme()
  const [range, setRange] = useState<Range>('1D')
  const [month, setMonth] = useState<Point[]>()
  const [width, setWidth] = useState(0)
  const [held, setHeld] = useState<number>()

  const askMonth = useCallback(() => {
    void loadMonth(coin.code)
      .catch(() => [])
      .then(setMonth)
  }, [coin.code])
  useEffect(() => {
    if (range === '1M' && month === undefined) askMonth()
  }, [range, month, askMonth])

  const points = useMemo(
    () => (range === '1M' ? month : range === '1D' ? price?.week.slice(-DAY) : price?.week),
    [range, month, price]
  )
  const loading = range === '1M' ? month === undefined : waiting

  const line = useMemo(() => {
    if (points === undefined || points.length < 2 || width === 0) return undefined
    const prices = points.map(({ price }) => price)
    const low = Math.min(...prices)
    const span = Math.max(...prices) - low || 1
    const at = points.map(({ price }, i) => ({
      x: (i / (points.length - 1)) * (width - DOT),
      y: PAD + (1 - (price - low) / span) * (HEIGHT - PAD * 2),
    }))
    return { at, d: at.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ') }
  }, [points, width])

  const first = points?.[0]
  const now = points?.[held ?? points.length - 1]
  // The day's own figure, so this and the list below never disagree.
  const change =
    range === '1D' ? price?.change : first && now ? (now.price / first.price - 1) * 100 : undefined
  const spot = held === undefined ? undefined : line?.at[held]
  const end = line?.at[line.at.length - 1]

  const hold = (x: number) => {
    if (points === undefined || width === 0) return
    setHeld(
      Math.min(
        points.length - 1,
        Math.max(0, Math.round((x / (width - DOT)) * (points.length - 1)))
      )
    )
  }

  return (
    <Card>
      <View style={styles.head}>
        <Coin code={coin.code} />
        <View style={{ flex: 1 }}>
          <Text weight={600} style={styles.name}>
            {coin.name}
          </Text>
          <Text color={theme.muted} style={styles.small}>
            {coin.code}
          </Text>
        </View>
        {now === undefined || change === undefined ? null : (
          <View style={{ alignItems: 'flex-end' }}>
            <Text weight={600} style={styles.price}>
              {priced(now.price)}
            </Text>
            <Text
              weight={500}
              color={change < 0 ? theme.down : theme.up}
              style={[styles.small, styles.figures]}
            >
              {held === undefined ? `${moved(change)} ${OVER[range]}` : when(now.at, range)}
            </Text>
          </View>
        )}
      </View>

      <View
        accessible
        accessibilityLabel={`${coin.name} price chart`}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={({ nativeEvent }) => hold(nativeEvent.locationX)}
        onResponderMove={({ nativeEvent }) => hold(nativeEvent.locationX)}
        onResponderRelease={() => setHeld(undefined)}
        onResponderTerminate={() => setHeld(undefined)}
        style={styles.chart}
      >
        {line === undefined ? (
          loading ? (
            <ActivityIndicator color={theme.muted} />
          ) : (
            <Pressable
              accessibilityRole="button"
              hitSlop={16}
              onPress={range === '1M' ? askMonth : onRetry}
            >
              <Text color={theme.muted} style={styles.small}>
                No prices right now. Tap to retry.
              </Text>
            </Pressable>
          )
        ) : (
          <Svg width={width} height={HEIGHT} pointerEvents="none">
            <Defs>
              <LinearGradient id="fall" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={theme.line} stopOpacity={0.24} />
                <Stop offset="1" stopColor={theme.line} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path d={`${line.d} L${width - DOT} ${HEIGHT} L0 ${HEIGHT} Z`} fill="url(#fall)" />
            <Path
              d={line.d}
              fill="none"
              stroke={theme.line}
              strokeWidth={2.2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {spot === undefined ? null : (
              <Line x1={spot.x} x2={spot.x} y1={0} y2={HEIGHT} stroke={theme.border} />
            )}
            {(spot ?? end) === undefined ? null : (
              <Circle
                cx={(spot ?? end)?.x ?? 0}
                cy={(spot ?? end)?.y ?? 0}
                r={5}
                fill={theme.line}
                stroke={theme.surface}
                strokeWidth={2.5}
              />
            )}
          </Svg>
        )}
      </View>

      <View style={styles.ranges}>
        {RANGES.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityState={{ selected: name === range }}
            hitSlop={6}
            onPress={() => setRange(name)}
            style={[styles.range, name === range ? { backgroundColor: theme.background } : null]}
          >
            <Text
              weight={600}
              color={name === range ? theme.text : theme.muted}
              style={styles.small}
            >
              {name}
            </Text>
          </Pressable>
        ))}
      </View>
    </Card>
  )
}

function when(at: number, range: Range): string {
  const date = new Date(at)
  const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  if (range === '1M') return day
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return range === '1D' ? time : `${day}, ${time}`
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 8 },
  name: { fontSize: 16, lineHeight: 22 },
  price: { fontSize: 17, lineHeight: 23, fontVariant: ['tabular-nums'] },
  small: { fontSize: 13, lineHeight: 18 },
  figures: { fontVariant: ['tabular-nums'] },
  chart: { height: HEIGHT, marginTop: 14, alignItems: 'center', justifyContent: 'center' },
  ranges: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  range: {
    minHeight: 34,
    minWidth: 64,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
