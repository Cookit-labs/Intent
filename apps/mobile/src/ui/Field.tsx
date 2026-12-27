import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native'

import { useTheme } from '../theme'

import { Text } from './Text'

interface Props extends TextInputProps {
  label: string
  /** A quiet line under the box: a hint, or what the number comes to. */
  note?: string | undefined
}

export function Field({ label, note, ...input }: Props) {
  const theme = useTheme()
  return (
    <View style={styles.field}>
      <Text weight={500} style={styles.label}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.muted}
        selectionColor={theme.accent}
        autoCorrect={false}
        {...input}
        style={[
          styles.input,
          { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      />
      {note === undefined ? null : (
        <Text color={theme.muted} style={styles.note}>
          {note}
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { fontSize: 15 },
  input: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: 'Inter_500Medium',
    fontSize: 17,
  },
  note: { fontSize: 13, lineHeight: 19 },
})
