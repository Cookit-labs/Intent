import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { useTheme } from '../theme'

export { ICONS } from './icons'

export function Icon({ d, size = 22, color }: { d: string; size?: number; color?: string }) {
  const theme = useTheme()
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256">
      <Path d={d} fill={color ?? theme.icon} />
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
