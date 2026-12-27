import { router, type Href } from 'expo-router'
import { Image, Pressable, StyleSheet, View, type ImageSourcePropType } from 'react-native'

import airtime from '../../../assets/pay/airtime.webp'
import bank from '../../../assets/pay/bank.webp'
import bills from '../../../assets/pay/bills.webp'
import send from '../../../assets/pay/send.webp'
import swap from '../../../assets/pay/swap.webp'
import { useTheme } from '../../theme'
import { Screen } from '../../ui/Screen'
import { Text } from '../../ui/Text'

export default function Pay() {
  return (
    <Screen tab>
      <Text accessibilityRole="header" weight={600} style={styles.title}>
        Pay
      </Text>
      <View style={styles.grid}>
        <Tile wide title="Send" detail="To any Stellar address" picture={send} href="/send" />
        <View style={styles.row}>
          <Tile title="Swap" detail="Between coins" picture={swap} href="/swap" />
          <Tile title="Off-ramp" detail="To a Nigerian bank" picture={bank} href="/off-ramp" />
        </View>
        <View style={styles.row}>
          <Tile soon title="Bills" detail="Coming soon" picture={bills} href="/bills" />
          <Tile soon title="Airtime" detail="Coming soon" picture={airtime} href="/airtime" />
        </View>
      </View>
    </Screen>
  )
}

function Tile({
  title,
  detail,
  picture,
  href,
  wide = false,
  soon = false,
}: {
  title: string
  detail: string
  picture: ImageSourcePropType
  href: Href
  wide?: boolean
  /** Not built yet, so it stands back. */
  soon?: boolean
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.tile,
        wide ? styles.wide : styles.half,
        {
          backgroundColor: wide ? theme.accent : theme.surface,
          borderColor: wide ? theme.accent : theme.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Image
        source={picture}
        accessible={false}
        style={[wide ? styles.big : styles.small, { opacity: soon ? 0.45 : 1 }]}
      />
      <View style={styles.words}>
        <Text
          weight={600}
          color={wide ? theme.onAccent : soon ? theme.muted : theme.text}
          style={wide ? styles.nameBig : styles.name}
        >
          {title}
        </Text>
        <Text color={wide ? '#d6d8f3' : theme.muted} style={styles.detail}>
          {detail}
        </Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  title: { fontSize: 32, lineHeight: 40, letterSpacing: -0.9 },
  grid: { gap: 12, marginHorizontal: -10 },
  row: { flexDirection: 'row', gap: 12 },
  tile: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    padding: 18,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  wide: { minHeight: 168 },
  half: { flex: 1, minHeight: 164 },
  big: { position: 'absolute', right: -6, top: -6, width: 184, height: 184 },
  small: { position: 'absolute', right: 2, top: 2, width: 104, height: 104 },
  words: { gap: 2 },
  nameBig: { fontSize: 28, lineHeight: 34, letterSpacing: -0.7 },
  name: { fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  detail: { fontSize: 13, lineHeight: 18 },
})
