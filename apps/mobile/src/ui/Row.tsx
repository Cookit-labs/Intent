import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'

import { IconCircle } from './Icon'
import { Text } from './Text'

interface Props {
  title: string
  detail?: string
  /** On the right, such as an amount. */
  end?: string
  icon?: string
  /** In place of an icon, such as a coin's logo. */
  leading?: ReactNode
  onPress?: () => void
}

export function Row({ title, detail, end, icon, leading, onPress }: Props) {
  const theme = useTheme()
  const content = (
    <>
      {leading}
      {icon === undefined ? null : <IconCircle d={icon} size={46} />}
      <View style={styles.middle}>
        <Text weight={500} style={styles.title}>
          {title}
        </Text>
        {detail === undefined ? null : (
          <Text color={theme.muted} style={styles.detail}>
            {detail}
          </Text>
        )}
      </View>
      {end === undefined ? null : (
        <Text weight={500} style={styles.title}>
          {end}
        </Text>
      )}
    </>
  )
  if (onPress === undefined) return <View style={styles.row}>{content}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      {content}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 5 },
  middle: { flex: 1, gap: 2 },
  title: { fontSize: 16, lineHeight: 22 },
  detail: { fontSize: 13, lineHeight: 19 },
})
