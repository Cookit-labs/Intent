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

/**
 * The same picture seen through a round piece of glass: larger, and bent more at the rim. `x` and `y`
 * are where the glass sits on the picture, and `width` and `height` are the picture's own.
 */
export function BackdropLens({
  size,
  x,
  y,
  width,
  height,
}: {
  size: number
  x: number
  y: number
  width: number
  height: number
}) {
  const through = (inset: number, scale: number) => {
    const across = size - inset * 2
    // Grown about the middle of the glass, so the middle stays in place.
    const from = (at: number) => across / 2 - (at + size / 2) * scale
    return (
      <View
        style={{
          position: 'absolute',
          left: inset,
          top: inset,
          width: across,
          height: across,
          borderRadius: across / 2,
          overflow: 'hidden',
        }}
      >
        <Image
          source={lanes}
          resizeMode="cover"
          fadeDuration={0}
          accessible={false}
          style={{
            position: 'absolute',
            left: from(x),
            top: from(y),
            width: width * scale,
            height: height * scale,
          }}
        />
        <View style={styles.lens} />
      </View>
    )
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {through(0, 1.9)}
      {through(size * 0.09, 1.45)}
      {through(size * 0.18, 1.2)}
    </View>
  )
}

const styles = StyleSheet.create({
  base: { ...StyleSheet.absoluteFill, backgroundColor: BACKDROP },
  picture: { width: '100%', height: '100%' },
  /** Lighter than the shade around it, because glass gathers light. */
  lens: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,7,9,0.2)' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6,7,9,0.44)' },
})
