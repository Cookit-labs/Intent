import { StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'

import { Text } from './Text'

/** What is about to happen, or what did, one line each. */
export function Details({ rows }: { rows: { label: string; value: string }[] }) {
  const theme = useTheme()
  return (
    <View style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {rows.map(({ label, value }, i) => (
        <View
          key={label}
          style={[styles.row, i === 0 ? null : { borderTopWidth: 1, borderColor: theme.border }]}
        >
          <Text color={theme.muted} style={styles.text}>
            {label}
          </Text>
          <Text weight={500} selectable style={[styles.text, styles.value]}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 14 },
  text: { fontSize: 15, lineHeight: 21 },
  value: { flex: 1, textAlign: 'right' },
})
