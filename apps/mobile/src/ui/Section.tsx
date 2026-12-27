import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'

import { Text } from './Text'

export function Section({
  title,
  onMore,
  children,
}: {
  title: string
  onMore?: () => void
  children: ReactNode
}) {
  const theme = useTheme()
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text accessibilityRole="header" weight={600} style={styles.title}>
          {title}
        </Text>
        {onMore === undefined ? null : (
          <Pressable accessibilityRole="button" hitSlop={14} onPress={onMore}>
            <Text weight={500} color={theme.muted} style={styles.more}>
              See all
            </Text>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: 10, marginTop: 14 },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  title: { fontSize: 19, lineHeight: 26, letterSpacing: -0.3 },
  more: { fontSize: 14, lineHeight: 20 },
})
