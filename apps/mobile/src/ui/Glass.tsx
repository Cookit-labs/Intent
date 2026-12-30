import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'

import { useTheme } from '../theme'

/** Apple's own liquid glass, on iPhones that have it. Everywhere else it is drawn here. */
export const REAL_GLASS = isLiquidGlassAvailable() && isGlassEffectAPIAvailable()

/** How far the bent light reaches in from the edge. */
const BEVEL = 7

/** The light in drawn glass: `edge`, `bevel` and `gloss`, for the shape in the same `Svg` to use. */
export function Light({ night, gleam, reach }: { night: boolean; gleam: number; reach: string }) {
  const theme = useTheme()
  return (
    <Defs>
      {/* Light comes in at the top left and goes out at the bottom right. */}
      <LinearGradient id="edge" x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#ffffff" stopOpacity={1} />
        <Stop offset="0.3" stopColor="#ffffff" stopOpacity={night ? 0.25 : 0.8} />
        <Stop offset="0.68" stopColor="#ffffff" stopOpacity={night ? 0.12 : 0.6} />
        <Stop offset="1" stopColor="#ffffff" stopOpacity={night ? 0.85 : 1} />
      </LinearGradient>
      <LinearGradient id="bevel" x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#ffffff" stopOpacity={night ? 0.2 : 0.8} />
        <Stop offset="0.4" stopColor="#ffffff" stopOpacity={0} />
        <Stop offset="0.65" stopColor={theme.line} stopOpacity={0} />
        <Stop offset="1" stopColor={theme.line} stopOpacity={night ? 0.5 : 0.2} />
      </LinearGradient>
      <RadialGradient id="gloss" cx="24%" cy="0%" rx="72%" ry={reach}>
        <Stop offset="0" stopColor="#ffffff" stopOpacity={gleam} />
        <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
      </RadialGradient>
    </Defs>
  )
}

/**
 * Clear glass that fills its parent: see-through in the middle, with light caught along its edge. Goes
 * first, under what is written on it. `dark` when what is behind it is dark in both themes.
 */
export function Glass({ radius, dark }: { radius: number; dark?: boolean }) {
  const theme = useTheme()
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 })
  const box = { ...StyleSheet.absoluteFill, borderRadius: radius }
  if (REAL_GLASS) return <GlassView pointerEvents="none" glassEffectStyle="clear" style={box} />
  const night = dark ?? theme.dark
  // On a big piece the shine stays a thin gleam at the top, or it would cloud the glass.
  const big = height > 100
  const gleam = night ? (big ? 0.2 : 0.5) : 0.9
  const ring = (inset: number) => ({
    x: inset,
    y: inset,
    width: width - inset * 2,
    height: height - inset * 2,
    rx: radius - inset,
    fill: 'none',
  })
  return (
    <View
      pointerEvents="none"
      onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}
      style={[box, { overflow: 'hidden' }]}
    >
      {width === 0 ? null : (
        <Svg width={width} height={height}>
          <Light
            night={night}
            gleam={gleam}
            reach={big ? `${(5600 / height).toFixed(1)}%` : '46%'}
          />
          <Rect width={width} height={height} fill="url(#gloss)" />
          {/* Two widths of the same light, so it fades inwards instead of stopping at a line. */}
          <Rect {...ring(BEVEL / 2 + 0.6)} stroke="url(#bevel)" strokeWidth={BEVEL} />
          <Rect {...ring(BEVEL / 4 + 0.6)} stroke="url(#bevel)" strokeWidth={BEVEL / 2} />
          {night ? null : <Rect {...ring(0.9)} stroke={theme.accent} strokeOpacity={0.28} />}
          <Rect {...ring(night ? 1.4 : 2)} stroke="url(#edge)" strokeWidth={1.6} />
        </Svg>
      )}
    </View>
  )
}
