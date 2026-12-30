import { setStringAsync } from 'expo-clipboard'
import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Mark } from '../Mark'
import { shortAddress } from '../money/recipient'
import { useTheme } from '../theme'

import { Avatar } from './Avatar'
import { Card } from './Card'
import { Icon, ICONS } from './Icon'
import { Text } from './Text'

const BADGE = 42
const COPIED_MS = 2000

interface Props {
  /** The person's own address. Absent until the backend has given it. */
  from: string | undefined
  /** The name that was typed, when it wasn't the address itself. */
  name: string | undefined
  to: string
}

/** Where the money leaves and where it goes. */
export function RouteCard({ from, name, to }: Props) {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  return (
    <Card>
      <End
        label="From"
        title="Your Intent account"
        detail={from === undefined ? undefined : shortAddress(from)}
        badge={
          <View style={[styles.badge, { backgroundColor: theme.dark ? '#2c2d35' : '#17181d' }]}>
            <Mark size={24} color="#ffffff" />
          </View>
        }
      />
      <View style={[styles.line, { backgroundColor: theme.border }]} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`To ${name ?? shortAddress(to)}. ${open ? 'Hide' : 'See'} full address`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((now) => !now)}
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
      >
        <End
          label="To"
          title={name ?? shortAddress(to)}
          detail={name === undefined ? undefined : shortAddress(to)}
          action={open ? 'Hide full address' : 'See full address'}
          badge={<Avatar address={to} size={BADGE} />}
          trailing={
            <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
              <Icon d={ICONS.chevron} size={16} />
            </View>
          }
        />
      </Pressable>
      {open ? <Full address={to} /> : null}
    </Card>
  )
}

function End({
  label,
  title,
  detail,
  action,
  badge,
  trailing,
}: {
  label: string
  title: string
  detail: string | undefined
  action?: string
  badge: ReactNode
  trailing?: ReactNode
}) {
  const theme = useTheme()
  return (
    <View style={styles.end}>
      {badge}
      <View style={styles.words}>
        <Text color={theme.muted} style={styles.small}>
          {label}
        </Text>
        <Text weight={600} numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {detail === undefined ? null : (
          <Text color={theme.muted} style={styles.small}>
            {detail}
          </Text>
        )}
        {action === undefined ? null : (
          <Text weight={500} color={theme.icon} style={styles.small}>
            {action}
          </Text>
        )}
      </View>
      {trailing}
    </View>
  )
}

/** Every character, in fours. A scam address can match both ends, so the middle has to be readable. */
function Full({ address }: { address: string }) {
  const theme = useTheme()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <View style={[styles.full, { backgroundColor: theme.background }]}>
      <View accessible accessibilityLabel={address} style={styles.groups}>
        {(address.match(/.{1,4}/g) ?? []).map((group, i) => (
          <Text key={i} weight={500} maxFontSizeMultiplier={1.3} style={styles.group}>
            {group}
          </Text>
        ))}
      </View>
      <View style={styles.foot}>
        <Text color={theme.muted} style={[styles.small, styles.hint]}>
          Check the middle too. Scam addresses copy the ends.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copied ? 'Copied' : 'Copy address'}
          hitSlop={8}
          onPress={() =>
            void setStringAsync(address).then(
              () => setCopied(true),
              () => undefined
            )
          }
          style={({ pressed }) => [styles.copy, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Icon d={ICONS.copy} size={16} />
          <Text weight={500} color={theme.icon} style={styles.small}>
            {copied ? 'Copied' : 'Copy'}
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  end: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { width: 2, height: 16, borderRadius: 1, marginLeft: BADGE / 2 - 1, marginVertical: -2 },
  words: { flex: 1, gap: 1 },
  title: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 13, lineHeight: 18 },
  full: { borderRadius: 14, padding: 14, gap: 12, marginTop: 4, marginBottom: 8 },
  groups: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 },
  group: { width: '25%', fontSize: 15, lineHeight: 21, letterSpacing: 0.6 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hint: { flex: 1 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
})
