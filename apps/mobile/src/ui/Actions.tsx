import { router, type Href } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import { IconCircle, ICONS } from './Icon'
import { Text } from './Text'

const ACTIONS: { label: string; d: string; href: Href }[] = [
  { label: 'Send', d: ICONS.send, href: '/send' },
  { label: 'Bills', d: ICONS.bills, href: '/bills' },
  { label: 'Airtime', d: ICONS.phone, href: '/airtime' },
  { label: 'Off-ramp', d: ICONS.bank, href: '/off-ramp' },
]

/** What Intent does, as a row of labelled icons. Only something to look at until signed in. */
export function Actions({ pressable = false }: { pressable?: boolean }) {
  return (
    <View style={styles.row}>
      {ACTIONS.map(({ label, d, href }) => {
        const content = (
          <>
            <IconCircle d={d} />
            <Text style={styles.label}>{label}</Text>
          </>
        )
        return pressable ? (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => router.push(href)}
            style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
          >
            {content}
          </Pressable>
        ) : (
          <View key={label} style={styles.action}>
            {content}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  action: { alignItems: 'center', gap: 8 },
  label: { fontSize: 13 },
})
