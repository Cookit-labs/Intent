import { Image, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { encode } from 'uqr'

import type { ChainId } from '../money/chains'

import { CHAIN_LOGOS } from './Coin'

/** An address as a QR code. Black on white in both themes, because some scanners need it. */
export function QrCode({ value, chain, size }: { value: string; chain: ChainId; size: number }) {
  // The highest correction level leaves room for the logo.
  const { data, size: cells } = encode(value, { ecc: 'H', border: 0 })
  const d = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')
  const logo = size * 0.2
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="QR code of your address"
      style={styles.card}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${cells} ${cells}`}>
        <Path d={d} fill="#0f0f12" />
      </Svg>
      <View style={[styles.logo, { borderRadius: logo }]}>
        <Image
          source={CHAIN_LOGOS[chain]}
          style={{ width: logo, height: logo, borderRadius: logo / 2 }}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 26,
    padding: 20,
  },
  logo: { position: 'absolute', backgroundColor: '#ffffff', padding: 4 },
})
