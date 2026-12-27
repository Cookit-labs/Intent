import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { LISTED, moved, priced, type Code, type Point } from '../money/market'
import { useTheme } from '../theme'
import { Card } from '../ui/Card'
import { Coin } from '../ui/Coin'
import { Text } from '../ui/Text'

import { PriceChart } from './PriceChart'
import { useMarket } from './useMarket'

const DAY = 25
const SPARK = { width: 64, height: 28 }

/** One coin with its chart, and every other coin under it. Pressing one puts it on top. */
export function Markets() {
  const theme = useTheme()
  const { market, reload } = useMarket()
  const [code, setCode] = useState<Code>('XLM')
  const coin = LISTED.find((listed) => listed.code === code) ?? LISTED[0]
  return (
    <View style={{ gap: 10 }}>
      <PriceChart
        key={code}
        coin={coin}
        price={market?.[code]}
        waiting={market === undefined}
        onRetry={reload}
      />
      <Card>
        {LISTED.filter((listed) => listed.code !== code).map((listed, i) => {
          const price = market?.[listed.code]
          return (
            <Pressable
              key={listed.code}
              accessibilityRole="button"
              accessibilityLabel={
                price === undefined
                  ? listed.name
                  : `${listed.name}, ${priced(price.now)}, ${moved(price.change)} today`
              }
              onPress={() => setCode(listed.code)}
              style={({ pressed }) => [
                styles.row,
                i === 0
                  ? null
                  : { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Coin code={listed.code} size={38} />
              <View style={styles.name}>
                <Text weight={600} numberOfLines={1} style={styles.title}>
                  {listed.name}
                </Text>
                <Text color={theme.muted} style={styles.detail}>
                  {listed.code}
                </Text>
              </View>
              {price === undefined ? null : <Spark points={price.week.slice(-DAY)} />}
              <View style={styles.end}>
                <Text weight={600} style={styles.title}>
                  {price === undefined ? '–' : priced(price.now)}
                </Text>
                {price === undefined ? null : (
                  <Text
                    weight={500}
                    color={price.change < 0 ? theme.down : theme.up}
                    style={styles.detail}
                  >
                    {moved(price.change)}
                  </Text>
                )}
              </View>
            </Pressable>
          )
        })}
      </Card>
      <Text color={theme.muted} style={styles.source}>
        Prices by CoinGecko
      </Text>
    </View>
  )
}

/** The last day in one small line. */
function Spark({ points }: { points: Point[] }) {
  const theme = useTheme()
  const d = useMemo(() => {
    const prices = points.map(({ price }) => price)
    const low = Math.min(...prices)
    const span = Math.max(...prices) - low || 1
    return prices
      .map((price, i) => {
        const x = 1 + (i / Math.max(1, prices.length - 1)) * (SPARK.width - 2)
        const y = 2 + (1 - (price - low) / span) * (SPARK.height - 4)
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
      })
      .join(' ')
  }, [points])
  return (
    <Svg width={SPARK.width} height={SPARK.height}>
      <Path d={d} fill="none" stroke={theme.line} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8 },
  name: { flex: 1 },
  end: { alignItems: 'flex-end', minWidth: 86 },
  title: { fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] },
  detail: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  source: { fontSize: 12, lineHeight: 17, paddingHorizontal: 4 },
})
