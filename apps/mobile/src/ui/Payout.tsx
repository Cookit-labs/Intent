import { StyleSheet, View } from 'react-native'

import { coins, naira } from '../money/amount'
import type { Order } from '../money/api'
import { useTheme } from '../theme'

import { BankLogo } from './BankLogo'
import { Card } from './Card'
import { Coin } from './Coin'
import { Icon, ICONS } from './Icon'
import { Text } from './Text'

/** What leaves, and what lands at the bank. */
export function PayoutSum({ order }: { order: Order }) {
  const theme = useTheme()
  return (
    <Card>
      <View style={styles.sum}>
        <View style={styles.line}>
          <Coin code="USDC" size={26} />
          <Text weight={600} style={styles.from}>
            {coins(order.amount, 'USDC')}
          </Text>
        </View>
        <Icon d={ICONS.down} size={18} color={theme.muted} />
        <BankLogo name={order.bankName} size={48} />
        <Text color={theme.muted} style={styles.small}>
          {`${order.accountName} gets`}
        </Text>
        <Text weight={700} numberOfLines={1} adjustsFontSizeToFit style={styles.to}>
          {naira(order.amountNgn)}
        </Text>
      </View>
    </Card>
  )
}

const STEPS = ['Dollars sent', 'Bank transfer', 'Paid']

/** How far along a payout is. */
export function PayoutSteps({ status }: { status: 'waiting' | 'processing' }) {
  const theme = useTheme()
  const reached = status === 'waiting' ? 0 : 1
  return (
    <View
      accessible
      accessibilityLabel={`Step ${reached + 1} of 3, ${STEPS[reached]}`}
      style={styles.steps}
    >
      {STEPS.map((label, i) => (
        <View key={label} style={styles.step}>
          <View
            style={[
              styles.bar,
              {
                backgroundColor: i > reached ? theme.border : theme.accent,
                opacity: i === reached ? 0.5 : 1,
              },
            ]}
          />
          <Text
            weight={i > reached ? 400 : 500}
            {...(i > reached ? { color: theme.muted } : {})}
            style={styles.stepText}
          >
            {label}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  sum: { alignItems: 'center', gap: 8, paddingVertical: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  from: { fontSize: 18, lineHeight: 25, fontVariant: ['tabular-nums'] },
  small: { fontSize: 14, lineHeight: 20 },
  to: { fontSize: 32, lineHeight: 40, letterSpacing: -0.9, fontVariant: ['tabular-nums'] },
  steps: { flexDirection: 'row', gap: 8 },
  step: { flex: 1, gap: 6 },
  bar: { height: 6, borderRadius: 3 },
  stepText: { fontSize: 13, lineHeight: 18 },
})
