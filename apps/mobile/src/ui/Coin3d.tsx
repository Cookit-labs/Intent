import { useMemo } from 'react'
import { Animated, View, type ImageSourcePropType } from 'react-native'

import avaxLarge from '../../assets/coins3d/avax-large.webp'
import avax from '../../assets/coins3d/avax.webp'
import btcLarge from '../../assets/coins3d/btc-large.webp'
import btc from '../../assets/coins3d/btc.webp'
import ethLarge from '../../assets/coins3d/eth-large.webp'
import eth from '../../assets/coins3d/eth.webp'
import monLarge from '../../assets/coins3d/mon-large.webp'
import mon from '../../assets/coins3d/mon.webp'
import nearLarge from '../../assets/coins3d/near-large.webp'
import near from '../../assets/coins3d/near.webp'
import solLarge from '../../assets/coins3d/sol-large.webp'
import sol from '../../assets/coins3d/sol.webp'
import suiLarge from '../../assets/coins3d/sui-large.webp'
import sui from '../../assets/coins3d/sui.webp'
import usdcLarge from '../../assets/coins3d/usdc-large.webp'
import usdc from '../../assets/coins3d/usdc.webp'
import usdtLarge from '../../assets/coins3d/usdt-large.webp'
import usdt from '../../assets/coins3d/usdt.webp'
import xlmLarge from '../../assets/coins3d/xlm-large.webp'
import xlm from '../../assets/coins3d/xlm.webp'

import { Coin } from './Coin'

/*
 * Each picture holds a rendered coin turning half way round in 24 steps, 6 across and 4 down. Both
 * faces are the same, so half a turn joins up with itself.
 */
const ACROSS = 6
const DOWN = 4
const STEPS = ACROSS * DOWN

const SHEETS: Record<string, { small: ImageSourcePropType; large: ImageSourcePropType }> = {
  AVAX: { small: avax, large: avaxLarge },
  BTC: { small: btc, large: btcLarge },
  ETH: { small: eth, large: ethLarge },
  MON: { small: mon, large: monLarge },
  NEAR: { small: near, large: nearLarge },
  SOL: { small: sol, large: solLarge },
  SUI: { small: sui, large: suiLarge },
  USDC: { small: usdc, large: usdcLarge },
  USDT: { small: usdt, large: usdtLarge },
  XLM: { small: xlm, large: xlmLarge },
}

/** Jumps from step to step, so two pictures are never half shown. */
function stepped(count: number, at: (step: number) => number) {
  const inputRange: number[] = []
  const outputRange: number[] = []
  for (let step = 0; step < count; step += 1) {
    inputRange.push(step / count, (step + 0.999) / count)
    outputRange.push(at(step), at(step))
  }
  return { inputRange, outputRange, extrapolate: 'clamp' as const }
}

interface Props {
  code: string
  size: number
  /** How many half turns it has made. At a whole number it rests, nearly facing you. */
  turn: Animated.Value | Animated.AnimatedInterpolation<number>
}

/** A coin with an edge and a raised logo that can turn. Flat when there is no rendering of it. */
export function Coin3d({ code, size, turn }: Props) {
  const sheet = SHEETS[code]
  const move = useMemo(() => {
    const step = Animated.modulo(turn, 1)
    return [
      { translateX: step.interpolate(stepped(STEPS, (i) => -(i % ACROSS) * size)) },
      { translateY: step.interpolate(stepped(STEPS, (i) => -Math.floor(i / ACROSS) * size)) },
    ]
  }, [turn, size])
  if (sheet === undefined) return <Coin code={code} size={size} />
  return (
    <View style={{ width: size, height: size, overflow: 'hidden' }}>
      <Animated.Image
        source={size > 60 ? sheet.large : sheet.small}
        accessible={false}
        fadeDuration={0}
        style={{ width: size * ACROSS, height: size * DOWN, transform: move }}
      />
    </View>
  )
}
