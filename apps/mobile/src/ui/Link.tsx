import { Pressable } from 'react-native'

import { useTheme } from '../theme'

import { Text } from './Text'

/** A quiet action in a line of its own. */
export function Link({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        minHeight: 44,
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text weight={500} color={theme.icon} style={{ fontSize: 15 }}>
        {label}
      </Text>
    </Pressable>
  )
}
