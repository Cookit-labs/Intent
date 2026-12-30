import { View } from 'react-native'

import { useTheme } from '../theme'

import { Text } from './Text'

/** Somebody saved, by their first letter. */
export function PersonFace({ name, size = 46 }: { name: string; size?: number }) {
  const theme = useTheme()
  const letter = /\p{L}|\p{N}/u.exec(name)?.[0] ?? '?'
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.accent,
      }}
    >
      <Text
        weight={600}
        color={theme.onAccent}
        maxFontSizeMultiplier={1}
        style={{ fontSize: size * 0.42 }}
      >
        {letter.toUpperCase()}
      </Text>
    </View>
  )
}
