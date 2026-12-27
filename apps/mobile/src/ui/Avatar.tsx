import { useMemo } from 'react'
import Svg, { Circle } from 'react-native-svg'

const BASES = ['#23253f', '#26272f', '#2b2e66', '#33353f']
const TONES = ['#c9cbf5', '#8489d8', '#5a60c4', '#9a9cab', '#e4e5ee']
/** Radius of each ring on a 40 by 40 grid. */
const RINGS = [15, 10.5, 6]

/** A stream of numbers fixed by the text, so one address always makes the same mark. */
function numbers(text: string): () => number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  }
  return () => {
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507)
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909)
    hash ^= hash >>> 16
    return (hash >>> 0) / 4294967296
  }
}

/** A mark made from an address: the same address always looks the same, and others rarely do. */
export function Avatar({ address, size }: { address: string; size: number }) {
  const { base, rings, core } = useMemo(() => {
    const next = numbers(address)
    const pick = (from: string[]) => from[Math.floor(next() * from.length)] ?? '#8489d8'
    return {
      base: pick(BASES),
      rings: RINGS.map((radius) => ({
        radius,
        color: pick(TONES),
        start: Math.round(next() * 360),
        length: (0.28 + next() * 0.5) * 2 * Math.PI * radius,
      })),
      core: pick(TONES),
    }
  }, [address])
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={20} fill={base} />
      {rings.map(({ radius, color, start, length }) => (
        <Circle
          key={radius}
          cx={20}
          cy={20}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={2.8}
          strokeLinecap="round"
          strokeDasharray={[length, 2 * Math.PI * radius - length]}
          rotation={start}
          origin="20, 20"
        />
      ))}
      <Circle cx={20} cy={20} r={2.2} fill={core} />
    </Svg>
  )
}
