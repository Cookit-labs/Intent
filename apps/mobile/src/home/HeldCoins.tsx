import { StyleSheet, View } from 'react-native'

import type { HeldCoin } from '../account/types'
import { coins, dollars } from '../money/amount'
import { coinName } from '../money/chains'
import { useTheme } from '../theme'
import { Coin } from '../ui/Coin'
import { Text } from '../ui/Text'

/** Every coin in the account: how much of it, and what that is worth. */
export function HeldCoins({ held, hidden }: { held: HeldCoin[]; hidden: boolean }) {
  const theme = useTheme()
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      {held.map(({ code, amount, usd }, i) => (
        <View
          key={code}
          accessible
          accessibilityLabel={
            hidden
              ? `${coinName(code) ?? code}, a hidden balance`
              : [coins(amount, code), usd === undefined ? '' : dollars(usd)].join(', ')
          }
          style={[
            styles.row,
            i === 0
              ? null
              : { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
          ]}
        >
          <Coin code={code} size={42} />
          <View style={styles.name}>
            <Text weight={600} numberOfLines={1} style={styles.title}>
              {coinName(code) ?? code}
            </Text>
            <Text color={theme.muted} numberOfLines={1} style={styles.detail}>
              {hidden ? '*****' : coins(amount, code)}
            </Text>
          </View>
          <Text weight={600} style={styles.title}>
            {hidden ? '*****' : usd === undefined ? '–' : dollars(usd)}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, paddingHorizontal: 16, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingVertical: 10 },
  name: { flex: 1, gap: 1 },
  title: { fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'] },
  detail: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
})
