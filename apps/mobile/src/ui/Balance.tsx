import { Pressable, StyleSheet, View } from 'react-native'

import { dollars } from '../money/amount'
import { useTheme } from '../theme'
import { useFlag } from '../useFlag'

import { Icon, ICONS } from './Icon'
import { Text } from './Text'

/** The balance, and whether it's hidden. Hiding is remembered on this phone. */
export function Balance({ amount, note }: { amount: string | undefined; note: string }) {
  const theme = useTheme()
  const [hidden, setHidden] = useFlag('balance-hidden')
  // Until the choice has been read, the amount stays covered.
  const covered = hidden !== false
  const shown = amount === undefined ? '–' : covered ? '••••••' : dollars(amount)
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.head}>
        <Text color={theme.muted} weight={500} style={styles.label}>
          USDC balance
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={covered ? 'Show balance' : 'Hide balance'}
          hitSlop={12}
          onPress={() => setHidden(!covered)}
        >
          <Icon d={covered ? ICONS.eye : ICONS.eyeOff} color={theme.muted} />
        </Pressable>
      </View>
      <Text
        weight={600}
        numberOfLines={1}
        adjustsFontSizeToFit
        accessibilityLabel={
          amount === undefined ? 'Balance unknown' : covered ? 'Balance hidden' : shown
        }
        style={styles.amount}
      >
        {shown}
      </Text>
      <Text color={theme.muted} style={styles.note}>
        {note}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 22, padding: 20, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 15 },
  amount: { fontSize: 46, lineHeight: 56, letterSpacing: -1.6, fontVariant: ['tabular-nums'] },
  note: { fontSize: 14, lineHeight: 20 },
})
