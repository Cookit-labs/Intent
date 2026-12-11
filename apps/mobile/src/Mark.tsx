import { StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { MARK_PATHS, MARK_RATIO, MARK_VIEWBOX, type MarkPiece } from './markPaths'

/** One piece of the Intent mark, laid over the others at full size so pieces can move on their own. */
export function MarkPieceView({
  piece,
  size,
  color,
}: {
  piece: MarkPiece
  size: number
  color: string
}) {
  return (
    <Svg
      width={size}
      height={size * MARK_RATIO}
      viewBox={MARK_VIEWBOX}
      style={StyleSheet.absoluteFill}
    >
      <Path d={MARK_PATHS[piece]} fill={color} />
    </Svg>
  )
}

/** The whole mark, still. Always one plain colour: black, white or ink, never indigo. */
export function Mark({ size, color }: { size: number; color: string }) {
  return (
    <View style={{ width: size, height: size * MARK_RATIO }}>
      <Svg width={size} height={size * MARK_RATIO} viewBox={MARK_VIEWBOX}>
        {(Object.keys(MARK_PATHS) as MarkPiece[]).map((piece) => (
          <Path key={piece} d={MARK_PATHS[piece]} fill={color} />
        ))}
      </Svg>
    </View>
  )
}
