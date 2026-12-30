import { ActivityIndicator, Pressable, StyleSheet } from 'react-native'

import { onGlass, useTheme } from '../theme'

import { Text } from './Text'

interface Props {
  label: string
  onPress: () => void
  /** `light` and `ghost` go on a dark picture, `soft` on glass. */
  kind?: 'primary' | 'secondary' | 'light' | 'ghost' | 'soft'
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
  const strong = kind === 'primary' || kind === 'light'
  const { color, box } = {
    primary: { color: theme.onAccent, box: { backgroundColor: theme.accent } },
    secondary: { color: theme.text, box: { borderWidth: 1, borderColor: theme.border } },
    light: { color: '#17181d', box: { backgroundColor: '#ffffff' } },
    soft: { color: theme.text, box: { backgroundColor: onGlass(theme) } },
    ghost: { color: '#ffffff', box: { backgroundColor: 'rgba(255,255,255,0.14)' } },
  }[kind]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, box, { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text weight={strong ? 600 : 500} color={color} style={styles.label}>
          {label}
        </Text>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: {
    minHeight: 54,
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 16, textAlign: 'center' },
})
