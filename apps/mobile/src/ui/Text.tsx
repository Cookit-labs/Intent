import { Text as NativeText, type TextProps } from 'react-native'

import { useTheme } from '../theme'

/** Inter by weight. React Native picks a loaded font by its family name, not by `fontWeight`. */
const FAMILY = {
  300: 'Inter_300Light',
  400: 'Inter_400Regular',
  500: 'Inter_500Medium',
  600: 'Inter_600SemiBold',
  700: 'Inter_700Bold',
} as const

interface Props extends TextProps {
  weight?: keyof typeof FAMILY
  color?: string
}

/** Use this for every piece of text, never React Native's own, so nothing falls back to the system font. */
export function Text({ weight = 400, color, style, ...rest }: Props) {
  const theme = useTheme()
  return (
    <NativeText
      {...rest}
      style={[{ fontFamily: FAMILY[weight], color: color ?? theme.text }, style]}
    />
  )
}

/** A light lead-in, then a bold ending, in lowercase and closed with a full stop. */
export function Headline({ light, bold }: { light: string; bold: string }) {
  return (
    <Text
      accessibilityRole="header"
      weight={300}
      style={{ fontSize: 40, lineHeight: 46, letterSpacing: -1.2 }}
    >
      {light} <Text weight={700}>{bold}</Text>
    </Text>
  )
}

export function Body({ children }: { children: string }) {
  const theme = useTheme()
  return (
    <Text color={theme.muted} style={{ fontSize: 17, lineHeight: 25 }}>
      {children}
    </Text>
  )
}
