import { StyleSheet, View } from 'react-native'

import { Text } from './Text'

/** What the screen is about, large, on a `Stage`'s picture. */
export function StageTitle({ light, bold, body }: { light: string; bold: string; body: string }) {
  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" weight={300} color="#ffffff" style={styles.title}>
        {light}{' '}
        <Text weight={700} color="#ffffff">
          {bold}
        </Text>
      </Text>
      <Text color="#d9dae2" style={styles.body}>
        {body}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { gap: 10, paddingTop: 34 },
  title: { fontSize: 34, lineHeight: 40, letterSpacing: -1 },
  body: { fontSize: 16, lineHeight: 24 },
})
