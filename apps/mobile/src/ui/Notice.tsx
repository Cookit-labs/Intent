import { StyleSheet, View } from 'react-native'

import type { Problem } from '../account/errors'
import { useTheme } from '../theme'

import { Text } from './Text'

/** What went wrong, in one plain sentence. The button next to it is the retry. */
export function Notice({ problem }: { problem: Problem | undefined }) {
  const theme = useTheme()
  if (problem === undefined) return null
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.border }]}
    >
      <Text style={styles.text}>{problem.message}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14 },
  text: { fontSize: 15, lineHeight: 22 },
})
