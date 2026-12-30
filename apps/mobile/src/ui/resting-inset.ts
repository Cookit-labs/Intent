/** The bottom inset with no keyboard: Android can count an open one in it, and the page already makes room for that. */
export function restingInset(now: number, atStart: number | undefined): number {
  return atStart === undefined ? now : Math.min(now, atStart)
}
