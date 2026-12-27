import { StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'

import { Button } from './Button'
import { Text } from './Text'

interface Props {
  title: string
  body: string
  label: string
  onPress: () => void
  busy?: boolean
  /** Needs attention, rather than being the next step. */
  warn?: boolean
}

/** One thing worth doing next, and the button that does it. */
export function Guide({ title, body, label, onPress, busy = false, warn = false }: Props) {
  const theme = useTheme()
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.box,
        { backgroundColor: theme.surface, borderColor: warn ? theme.warn : theme.border },
      ]}
    >
      <Text weight={600} style={styles.title}>
        {title}
      </Text>
      <Text color={theme.muted} style={styles.body}>
        {body}
      </Text>
      <Button kind={warn ? 'secondary' : 'primary'} label={label} busy={busy} onPress={onPress} />
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 8 },
  title: { fontSize: 17, lineHeight: 24 },
  body: { fontSize: 15, lineHeight: 22, marginBottom: 8 },
})
