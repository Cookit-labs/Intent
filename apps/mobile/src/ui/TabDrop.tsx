import { useLayoutEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  useAnimatedProps,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Path, type PathProps } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'

import { useTheme } from '../theme'
import { useReducedMotion } from '../useReducedMotion'

import { Light } from './Glass'
import { isStill, outline, pull, rest, step, type Drop } from './tab-drop'

const SIZE = { width: 66, height: 54 }
/** How far the bent light reaches in from the edge. */
const BEVEL = 6
const AnimatedPath = Animated.createAnimatedComponent(Path)

/**
 * Glass behind the open tab. On a change its front reaches the new tab while its back still sticks
 * to the old one, then lets go and snaps across.
 */
export function TabDrop({
  index,
  count,
  height,
}: {
  index: number
  count: number
  height: number
}) {
  const [width, setWidth] = useState(0)
  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    >
      {/* A new width, as when the phone turns, puts it straight on its tab. */}
      {width === 0 ? null : (
        <Glide key={width} at={((index + 0.5) * width) / count} width={width} height={height} />
      )}
    </View>
  )
}

function Glide({ at, width, height }: { at: number; width: number; height: number }) {
  const theme = useTheme()
  const reduced = useReducedMotion()
  const drop = useSharedValue<Drop>(rest(at))
  const goal = useSharedValue(at)

  const latest = useRef(at)

  // Nothing runs while the drop is still. A stop meant for an earlier tab is ignored.
  const stop = (reached: number) => {
    if (reached === latest.current) frames.setActive(false)
  }
  const frames = useFrameCallback(({ timeSincePreviousFrame }) => {
    if (drop.value.target !== goal.value) drop.value = pull(drop.value, goal.value)
    if (isStill(drop.value)) scheduleOnRN(stop, goal.value)
    else drop.value = step(drop.value, timeSincePreviousFrame ?? 16)
  }, false)

  useLayoutEffect(() => {
    if (latest.current === at) return
    latest.current = at
    goal.value = at
    if (reduced === false) frames.setActive(true)
    else drop.value = rest(at)
  }, [at, reduced, drop, goal, frames])

  const night = theme.dark
  const piece = { drop, middle: height / 2 }
  return (
    <Svg width={width} height={height}>
      <Light night={night} gleam={night ? 0.32 : 0.9} reach="46%" />
      <Piece {...piece} fill={theme.accent} fillOpacity={night ? 0.22 : 0.08} />
      <Piece {...piece} fill="url(#gloss)" />
      <Piece {...piece} inset={BEVEL / 2 + 0.6} stroke="url(#bevel)" strokeWidth={BEVEL} />
      <Piece {...piece} inset={BEVEL / 4 + 0.6} stroke="url(#bevel)" strokeWidth={BEVEL / 2} />
      {night ? null : <Piece {...piece} inset={0.9} stroke={theme.accent} strokeOpacity={0.28} />}
      <Piece {...piece} inset={night ? 1.4 : 2} stroke="url(#edge)" strokeWidth={1.6} />
    </Svg>
  )
}

/** The drop's outline, or a line `inset` from it. */
function Piece({
  drop,
  middle,
  inset = 0,
  ...paint
}: { drop: SharedValue<Drop>; middle: number; inset?: number } & PathProps) {
  const size = { width: SIZE.width - inset * 2, height: SIZE.height - inset * 2 }
  const animatedProps = useAnimatedProps(() => ({ d: outline(drop.value, size, middle) }))
  return <AnimatedPath fill="none" {...paint} animatedProps={animatedProps} />
}
