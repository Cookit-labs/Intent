import { router, type Href } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'

import { Icon, ICONS } from './Icon'
import { Text } from './Text'

const ACTIONS: { label: string; d: string; href: Href }[] = [
  { label: 'Receive', d: ICONS.receive, href: '/receive' },
  { label: 'Send', d: ICONS.send, href: '/send' },
  { label: 'Swap', d: ICONS.swap, href: '/swap' },
]

/** The few things home offers directly. Everything else is on the Pay tab. */
export function Actions() {
  const theme = useTheme()
  return (
    <View style={styles.row}>
      {ACTIONS.map(({ label, d, href }) => (
        <Pressable
          key={label}
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => router.push(href)}
          style={({ pressed }) => [
            styles.action,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              opacity: pressed ? 0.6 : 1,
            },
          ]}
        >
          <Icon d={d} size={20} />
          <Text weight={500} maxFontSizeMultiplier={1.4} style={styles.label}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 68,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
  },
  label: { fontSize: 14 },
})
