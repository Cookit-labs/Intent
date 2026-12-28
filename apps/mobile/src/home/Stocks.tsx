import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { moved, priced, STOCKS, type Market, type Stock } from '../money/market'
import { useTheme } from '../theme'
import { Coin } from '../ui/Coin'
import { Sheet } from '../ui/Sheet'
import { Text } from '../ui/Text'

import { PriceChart } from './PriceChart'
import { Spark } from './Spark'

/** Stocks side by side. Pressing one opens its chart. */
export function Stocks({ market, reload }: { market: Market | undefined; reload: () => void }) {
  const theme = useTheme()
  const [open, setOpen] = useState<Stock>()
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.strip}
        contentContainerStyle={styles.row}
      >
        {STOCKS.map((stock) => {
          const price = market?.[stock.code]
          return (
            <Pressable
              key={stock.code}
              accessibilityRole="button"
              accessibilityLabel={
                price === undefined
                  ? stock.name
                  : `${stock.name}, ${priced(price.now)}, ${moved(price.change)} today`
              }
              onPress={() => setOpen(stock)}
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <View style={styles.top}>
                <Coin code={stock.code} size={38} />
                {price === undefined ? null : <Spark points={price.week} />}
              </View>
              <View>
                <Text weight={600} numberOfLines={1} style={styles.name}>
                  {stock.name}
                </Text>
                <Text weight={500} style={styles.price}>
                  {price === undefined ? '–' : priced(price.now)}
                </Text>
                {price === undefined ? null : (
                  <Text
                    weight={500}
                    color={price.change < 0 ? theme.down : theme.up}
                    style={styles.change}
                  >
                    {moved(price.change)}
                  </Text>
                )}
              </View>
            </Pressable>
          )
        })}
      </ScrollView>
      {open === undefined ? null : (
        <Sheet title={open.name} onClose={() => setOpen(undefined)}>
          {() => (
            <View style={styles.sheet}>
              <PriceChart
                coin={open}
                price={market?.[open.code]}
                waiting={market === undefined}
                onRetry={reload}
              />
              <Text color={theme.muted} style={styles.note}>
                {`${open.code} is a token that follows the price of ${open.name}. You can't buy it in Intent yet.`}
              </Text>
            </View>
          )}
        </Sheet>
      )}
    </>
  )
}

const styles = StyleSheet.create({
  /** Runs to both edges of the screen, so it reads as something to swipe. */
  strip: { marginHorizontal: -16 },
  row: { gap: 10, paddingHorizontal: 16 },
  tile: {
    width: 156,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    padding: 14,
    gap: 16,
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { fontSize: 15, lineHeight: 21 },
  price: { fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] },
  change: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  sheet: { gap: 12, paddingHorizontal: 16, paddingBottom: 6 },
  note: { fontSize: 13, lineHeight: 19, paddingHorizontal: 4 },
})
