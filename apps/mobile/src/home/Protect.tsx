import { router, type Href } from 'expo-router'
import { Image, Pressable, StyleSheet, View } from 'react-native'

import keyThumb from '../../assets/home/key.webp'
import { waitLeft } from '../account/recovery'
import type { PhoneRecovery } from '../account/types'
import { useTheme } from '../theme'
import { Icon, ICONS } from '../ui/Icon'
import { Text } from '../ui/Text'

/** For someone whose only key is this phone. */
export const Protect = () => (
  <KeyCard
    href="/recovery"
    title="Add a second way in"
    detail="One lost phone locks you out for good"
  />
)

/** While a new phone waits to take over: on that phone how long is left, on any other a warning. */
export function TakeOver({ recovery }: { recovery: PhoneRecovery }) {
  const left = waitLeft(recovery.readyAt, Date.now())
  const [title, detail] = !recovery.here
    ? ['A new phone wants your account', "Stop it if it isn't yours"]
    : left === undefined
      ? ['Your wait is over', 'Finish moving to this phone']
      : [`This phone can pay in ${left}`, 'Until then you can look around']
  return <KeyCard href="/recovering" title={title} detail={detail} />
}

function KeyCard({ href, title, detail }: { href: Href; title: string; detail: string }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(href)}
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
          {title}
        </Text>
        <Text color={theme.warn} style={styles.rowDetail}>
          {detail}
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
