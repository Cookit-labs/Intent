import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'

import { Icon, ICONS } from './Icon'
import { Text } from './Text'

export interface Detail {
  label: string
  value: string
  /** Before the value, such as a bank's logo. */
  mark?: ReactNode
  /** Opens a page about it outside the app. */
  onOpen?: () => void
}

/** What is about to happen, or what did, one line each. */
export function Details({ rows }: { rows: Detail[] }) {
  const theme = useTheme()
  return (
    <View style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {rows.map(({ label, value, mark, onOpen }, i) => {
        const line = (
          <>
            <Text color={theme.muted} style={styles.text}>
              {label}
            </Text>
            <View style={styles.end}>
              {mark}
              <Text
                weight={500}
                selectable={onOpen === undefined}
                {...(onOpen === undefined ? {} : { color: theme.icon })}
                style={[styles.text, styles.value]}
              >
                {value}
              </Text>
              {onOpen === undefined ? null : <Icon d={ICONS.out} size={15} />}
            </View>
          </>
        )
        const rule = i === 0 ? null : { borderTopWidth: 1, borderColor: theme.border }
        return onOpen === undefined ? (
          <View key={label} style={[styles.row, rule]}>
            {line}
          </View>
        ) : (
          <Pressable
            key={label}
            accessibilityRole="link"
            accessibilityLabel={`${label} ${value}`}
            accessibilityHint="Opens Stellar Expert"
            onPress={onOpen}
            style={({ pressed }) => [styles.row, rule, { opacity: pressed ? 0.6 : 1 }]}
          >
            {line}
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 14 },
  end: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  text: { fontSize: 15, lineHeight: 21 },
  value: { flexShrink: 1, textAlign: 'right' },
})
