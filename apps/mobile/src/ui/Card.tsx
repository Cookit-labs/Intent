import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'

/** A quiet surface for things that belong together. */
export function Card({ children }: { children: ReactNode }) {
  const theme = useTheme()
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
})
