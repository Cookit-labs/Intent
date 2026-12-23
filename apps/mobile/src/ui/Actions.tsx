import { StyleSheet, View } from 'react-native'

import { IconCircle, ICONS } from './Icon'
import { Text } from './Text'

const ACTIONS = [
  { label: 'Send', d: ICONS.send },
  { label: 'Bills', d: ICONS.bills },
  { label: 'Airtime', d: ICONS.phone },
  { label: 'Off-ramp', d: ICONS.bank },
]

/** What Intent does, as a row of labelled icons. Not pressable yet. */
export function Actions() {
  return (
    <View style={styles.row}>
      {ACTIONS.map(({ label, d }) => (
        <View key={label} style={styles.action}>
          <IconCircle d={d} />
          <Text style={styles.label}>{label}</Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  action: { alignItems: 'center', gap: 8 },
  label: { fontSize: 13 },
})
