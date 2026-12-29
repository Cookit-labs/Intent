import { StyleSheet, View } from 'react-native'

const HEIGHT = 28
const BAR = 3
const GAP = 2
/** How much width one bar takes. */
export const BAR_STEP = BAR + GAP

/** Sound as bars, the newest on the right. */
export function Waveform({ levels, color }: { levels: readonly number[]; color: string }) {
  return (
    <View accessible={false} style={styles.bars}>
      {levels.map((level, i) => (
        <View
          key={i}
          style={[
            styles.bar,
            { height: Math.max(BAR, Math.round(level * HEIGHT)), backgroundColor: color },
          ]}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  bars: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: HEIGHT,
    gap: GAP,
  },
  bar: { width: BAR, borderRadius: BAR / 2 },
})
