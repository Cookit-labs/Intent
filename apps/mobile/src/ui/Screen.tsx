import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Mark } from '../Mark'
import { useTheme } from '../theme'

/** The logo, the content, and the buttons at the bottom. Scrolls when large text needs the room. */
export function Screen({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 },
      ]}
    >
      <Mark size={44} color={theme.mark} />
      <View style={styles.middle}>{children}</View>
      <View style={styles.footer}>{footer}</View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', gap: 24, paddingHorizontal: 28 },
  middle: { gap: 16 },
  footer: { gap: 12 },
})
