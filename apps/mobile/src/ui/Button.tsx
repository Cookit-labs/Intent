import { ActivityIndicator, Pressable, StyleSheet } from 'react-native'

import { useTheme } from '../theme'

import { Text } from './Text'

interface Props {
  label: string
  onPress: () => void
  kind?: 'primary' | 'secondary'
  busy?: boolean
  disabled?: boolean
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  busy = false,
  disabled = false,
}: Props) {
  const theme = useTheme()
  const primary = kind === 'primary'
  const color = primary ? theme.onAccent : theme.text
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? { backgroundColor: theme.accent } : { borderWidth: 1, borderColor: theme.border },
        { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text weight={primary ? 600 : 500} color={color} style={styles.label}>
          {label}
        </Text>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: {
    minHeight: 54,
    borderRadius: 27,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 16, textAlign: 'center' },
})
