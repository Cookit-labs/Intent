import { router } from 'expo-router'
import { Image, Pressable, StyleSheet, View } from 'react-native'

import keyThumb from '../../assets/home/key.webp'
import { useTheme } from '../theme'
import { Icon, ICONS } from '../ui/Icon'
import { Text } from '../ui/Text'

/** For someone whose only key is this phone. */
export function Protect() {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/recovery')}
      style={({ pressed }) => [
        styles.protect,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Image source={keyThumb} accessible={false} style={styles.thumb} />
      <View style={{ flex: 1 }}>
        <Text weight={600} style={styles.rowTitle}>
          Add a second way in
        </Text>
        <Text color={theme.warn} style={styles.rowDetail}>
          One lost phone locks you out for good
        </Text>
      </View>
      <Icon d={ICONS.chevron} size={18} color={theme.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  protect: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    padding: 10,
    paddingRight: 16,
  },
  thumb: { width: 60, height: 60, borderRadius: 15 },
  rowTitle: { fontSize: 16, lineHeight: 22 },
  rowDetail: { fontSize: 13, lineHeight: 18 },
})
