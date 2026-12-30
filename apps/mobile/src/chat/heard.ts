export const MAX_MESSAGE = 500

/** Speech comes back with token names spelled out, which neither the reader nor the person expects. */
export function tidy(said: string): string {
  return said
    .replace(/\bu\.?\s?s\.?\s?d\.?\s?c\b/gi, 'USDC')
    .replace(/\bx\.?\s?l\.?\s?m\b/gi, 'XLM')
    .replace(/\boff ramp/gi, (words) => words.replace(' ', '-'))
    .trim()
    .slice(0, MAX_MESSAGE)
}

/** The quietest sound that moves the waveform, in decibels below the loudest there is. */
const FLOOR = -50

/** How loud a moment was, from 0 to 1. */
export function loudness(decibels: number | undefined): number {
  if (decibels === undefined || !Number.isFinite(decibels)) return 0
  return Math.min(1, Math.max(0, 1 - decibels / FLOOR))
}

/** Below this at its loudest, nobody spoke. */
const SPOKEN = 0.25
export const isSilent = (levels: readonly number[]): boolean =>
  !levels.some((level) => level >= SPOKEN)

/** A whole recording in `count` bars, each as loud as the stretch it covers was on average. */
export function squeeze(levels: readonly number[], count: number): number[] {
  if (levels.length <= count) return [...levels]
  return Array.from({ length: count }, (_, i) => {
    const part = levels.slice(
      Math.floor((i * levels.length) / count),
      Math.floor(((i + 1) * levels.length) / count)
    )
    return part.reduce((sum, level) => sum + level, 0) / part.length
  })
}

/** `75` as `1:15`. */
export const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
