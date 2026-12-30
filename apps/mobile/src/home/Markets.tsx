import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { LISTED, moved, priced, type Code, type Market } from '../money/market'
import { useTheme } from '../theme'
import { Card } from '../ui/Card'
import { Coin } from '../ui/Coin'
import { Text } from '../ui/Text'

import { PriceChart } from './PriceChart'
import { Spark } from './Spark'

/** One coin with its chart, and every other coin under it. Pressing one puts it on top. */
export function Markets({ market, reload }: { market: Market | undefined; reload: () => void }) {
  const theme = useTheme()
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
              {price === undefined ? null : <Spark points={price.week} />}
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

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8 },
  name: { flex: 1 },
  end: { alignItems: 'flex-end', minWidth: 86 },
  title: { fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] },
  detail: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  source: { fontSize: 12, lineHeight: 17, paddingHorizontal: 4 },
})
