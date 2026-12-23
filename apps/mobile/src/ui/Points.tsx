import { StyleSheet, View } from 'react-native'

import { IconCircle } from './Icon'
import { Text } from './Text'

/** A short list of facts, each with an icon. */
export function Points({ items }: { items: { d: string; text: string }[] }) {
  return (
    <View style={styles.list}>
      {items.map(({ d, text }) => (
        <View key={text} style={styles.item}>
          <IconCircle d={d} size={46} />
          <Text style={styles.text}>{text}</Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: 16, marginTop: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  text: { flex: 1, fontSize: 15, lineHeight: 22 },
})
