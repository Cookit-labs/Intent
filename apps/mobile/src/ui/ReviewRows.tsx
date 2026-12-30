import { StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'

import { Card } from './Card'
import { Text } from './Text'

export interface ReviewRow {
  label: string
  /** Quiet, beside the label. */
  note?: string
  value: string
  strong?: boolean
}

/** What a payment costs and when it lands, one line each. */
export function ReviewRows({ rows }: { rows: ReviewRow[] }) {
  const theme = useTheme()
  return (
    <Card>
      {rows.map(({ label, note, value, strong = false }) => (
        <View key={label} accessible style={styles.row}>
          <Text color={theme.muted} style={styles.text}>
            {label}
            {note === undefined ? '' : ` (${note})`}
          </Text>
          <Text weight={strong ? 600 : 500} style={[styles.text, styles.value]}>
            {value}
          </Text>
        </View>
      ))}
    </Card>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 9 },
  text: { fontSize: 15, lineHeight: 21 },
  value: { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
})
