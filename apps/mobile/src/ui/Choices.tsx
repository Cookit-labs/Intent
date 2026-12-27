import { Pressable, ScrollView, StyleSheet } from 'react-native'

import { useTheme } from '../theme'

import { Text } from './Text'

interface Props {
  options: string[]
  value: string
  onChange: (value: string) => void
}

/** Pick one of a few short words, in a row that scrolls. */
export function Choices({ options, value, onChange }: Props) {
  const theme = useTheme()
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.bar}
      contentContainerStyle={styles.row}
    >
      {options.map((option) => {
        const selected = option === value
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={option}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? theme.accent : theme.surface,
                borderColor: selected ? theme.accent : theme.border,
              },
            ]}
          >
            <Text weight={500} color={selected ? theme.onAccent : theme.text} style={styles.text}>
              {option}
            </Text>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0 },
  row: { gap: 8 },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 18,
  },
  text: { fontSize: 15 },
})
