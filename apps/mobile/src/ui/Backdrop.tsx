import { Image, StyleSheet, View } from 'react-native'

import lanes from '../../assets/home/lanes.webp'

/** What shows until the picture is drawn. */
export const BACKDROP = '#060709'

/** The brand's picture, darkened so white text reads on it. Fills its parent. */
export function Backdrop() {
  return (
    <View style={styles.base}>
      <Image
        source={lanes}
        resizeMode="cover"
        fadeDuration={0}
        accessible={false}
        style={styles.picture}
      />
      {/* One even shade. A drawn gradient stopped short of the edges and left a line. */}
      <View style={styles.shade} />
    </View>
  )
}

const styles = StyleSheet.create({
  base: { ...StyleSheet.absoluteFill, backgroundColor: BACKDROP },
  picture: { width: '100%', height: '100%' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,7,9,0.44)' },
})
