import { router } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import { dollars } from '../money/amount'
import { movable, total } from '../sweep/sweep'
import { useSmallCoins } from '../sweep/useSmallCoins'
import { useTheme } from '../theme'
import { Coin } from '../ui/Coin'
import { Icon, ICONS } from '../ui/Icon'
import { Text } from '../ui/Text'

const SHOWN = 3

/** What is scattered over the blockchains, and the way to turn it into XLM. */
export function SmallCoins({ hidden }: { hidden: boolean }) {
  const theme = useTheme()
  const coins = movable(useSmallCoins())
  if (coins.length === 0) return null
  const { usd } = total(coins, new Set(coins.map(({ id }) => id)))
  const codes = [...new Set(coins.map(({ code }) => code))].slice(0, SHOWN)
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/sweep')}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.surface, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={styles.pile}>
        {codes.map((code, i) => (
          <View
            key={code}
            style={[
              styles.coin,
              { backgroundColor: theme.surface, marginLeft: i === 0 ? 0 : -16, zIndex: SHOWN - i },
            ]}
          >
            <Coin code={code} size={34} />
          </View>
        ))}
      </View>
      <View style={{ flex: 1 }}>
        <Text weight={600} style={styles.title}>
          {hidden ? 'You have small coins' : `${dollars(usd)} in small coins`}
        </Text>
        <Text color={theme.muted} style={styles.detail}>
          Turn them all into XLM
        </Text>
      </View>
      <Icon d={ICONS.chevron} size={18} color={theme.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 80,
    borderRadius: 22,
    paddingLeft: 14,
    paddingRight: 16,
    paddingVertical: 12,
  },
  pile: { flexDirection: 'row' },
  coin: { padding: 2, borderRadius: 19 },
  title: { fontSize: 16, lineHeight: 22 },
  detail: { fontSize: 13, lineHeight: 18 },
})
