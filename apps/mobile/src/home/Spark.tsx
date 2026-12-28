import { useMemo } from 'react'
import Svg, { Path } from 'react-native-svg'

import type { Point } from '../money/market'
import { useTheme } from '../theme'

/** Hours in a day, and the price now. */
const DAY = 25
const SPARK = { width: 64, height: 28 }

/** The last day of a week's prices, in one small line. */
export function Spark({ points }: { points: Point[] }) {
  const theme = useTheme()
  const d = useMemo(() => {
    const prices = points.slice(-DAY).map(({ price }) => price)
    const low = Math.min(...prices)
    const span = Math.max(...prices) - low || 1
    return prices
      .map((price, i) => {
        const x = 1 + (i / Math.max(1, prices.length - 1)) * (SPARK.width - 2)
        const y = 2 + (1 - (price - low) / span) * (SPARK.height - 4)
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
      })
      .join(' ')
  }, [points])
  return (
    <Svg width={SPARK.width} height={SPARK.height}>
      <Path d={d} fill="none" stroke={theme.line} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  )
}
