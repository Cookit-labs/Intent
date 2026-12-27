/** Always this many, so a covered balance doesn't give away how long it is. */
export const STARS = 6

const isDigit = (char: string) => char >= '0' && char <= '9'
const spin = (text: string, random: () => number) =>
  [...text].map((char) => (isDigit(char) ? String(Math.floor(random() * 10)) : char)).join('')

/** How much of the way is only counting, before anything settles. */
const COUNT = 0.35

/**
 * The balance on its way to being covered: `at` 0 is the amount and 1 is all asterisks. First every
 * digit counts, then they turn into asterisks from the left.
 */
export function covering(text: string, at: number, random: () => number = Math.random): string {
  if (at <= 0) return text
  if (at >= 1) return '*'.repeat(STARS)
  if (at < COUNT) return spin(text, random)
  const settled = (at - COUNT) / (1 - COUNT)
  const stars = Math.floor(settled * STARS)
  const length = Math.round(text.length + (STARS - text.length) * settled)
  return '*'.repeat(stars) + spin(text.padEnd(STARS, '0').slice(stars, length), random)
}

/** And back: the digits count, then settle from the left. */
export function uncovering(text: string, at: number, random: () => number = Math.random): string {
  if (at <= 0) return '*'.repeat(STARS)
  if (at >= 1) return text
  const settled = Math.floor(Math.max(0, (at - COUNT) / (1 - COUNT)) * text.length)
  return text.slice(0, settled) + spin(text.slice(settled), random)
}
