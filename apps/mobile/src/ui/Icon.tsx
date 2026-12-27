import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { useTheme } from '../theme'

export const ICONS = {
  send: 'M5 12h14M13 6l6 6-6 6',
  bills: 'M13 3 5 14h6l-1 7 8-11h-6l1-7z',
  phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  bank: 'M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18',
  laptop: 'M5 5h14a1 1 0 0 1 1 1v10H4V6a1 1 0 0 1 1-1zM2 19h20',
  key: 'M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h9M17 12v4M21 12v3',
  face: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9v1M15 9v1M9 15c1.8 1.3 4.2 1.3 6 0',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  home: 'M4 11 12 4l8 7M6 10v10h12V10M10 20v-6h4v6',
  pay: 'M3 7h18v11H3zM3 11h18M7 15h3',
  chat: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  activity: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  swap: 'M4 9h15l-4-4M20 15H5l4 4',
  back: 'M19 12H5M11 6l-6 6 6 6',
  eye: 'M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff:
    'M4 4l16 16M9.5 5.8A10 10 0 0 1 12 5.5c6 0 10 6.5 10 6.5a18 18 0 0 1-3 3.5M6.5 7.6A17 17 0 0 0 2 12s4 6.5 10 6.5a10 10 0 0 0 4-.8',
  receive: 'M12 4v12M6 11l6 6 6-6M5 20h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cloud: 'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 11a3.5 3.5 0 0 1-.5 7z',
} as const

export function Icon({ d, size = 22, color }: { d: string; size?: number; color?: string }) {
  const theme = useTheme()
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? theme.icon}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d={d} />
    </Svg>
  )
}

export function IconCircle({ d, size = 58 }: { d: string; size?: number }) {
  const theme = useTheme()
  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}
    >
      <Icon d={d} />
    </View>
  )
}

const styles = StyleSheet.create({
  circle: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
})
