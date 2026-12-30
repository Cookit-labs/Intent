/*
 * How the glass behind the open tab moves and what it looks like on the way. Every function here also
 * runs on the phone's drawing thread, so opening a tab can't hold it up.
 */

/** The drop of glass behind the open tab. Its front (`lead`) and back (`tail`) move on their own. */
export interface Drop {
  lead: number
  tail: number
  leadSpeed: number
  tailSpeed: number
  /** The centre of the tab it is going to. */
  target: number
  /** Whether its back still sticks to the tab it is leaving. */
  stuck: boolean
}

export interface Size {
  width: number
  height: number
}

export function rest(at: number): Drop {
  'worklet'
  return { lead: at, tail: at, leadSpeed: 0, tailSpeed: 0, target: at, stuck: false }
}

/** Sends it to another tab, from wherever it is now. */
export function pull(drop: Drop, target: number): Drop {
  'worklet'
  return { ...drop, target, stuck: true }
}

/** How much of the way the front covers before the back lets go. */
const LET_GO = 0.75
const LEAD = { pull: 380, drag: 30 }
const STUCK = { pull: 14, drag: 12 }
const FREE = { pull: 460, drag: 31 }
const TICK = 1 / 240

export function isStill({ lead, tail, target }: Drop): boolean {
  'worklet'
  return lead === target && tail === target
}

/** Where it is `ms` later. A long pause counts as a short one, so it never jumps. */
export function step(drop: Drop, ms: number): Drop {
  'worklet'
  let { lead, tail, leadSpeed, tailSpeed, stuck } = drop
  const { target } = drop
  for (let left = Math.min(ms, 100) / 1000; left > 0; left -= TICK) {
    const dt = Math.min(left, TICK)
    leadSpeed += (LEAD.pull * (target - lead) - LEAD.drag * leadSpeed) * dt
    lead += leadSpeed * dt
    if (stuck && Math.abs(target - lead) <= Math.abs(target - tail) * (1 - LET_GO)) stuck = false
    const { pull: force, drag } = stuck ? STUCK : FREE
    tailSpeed += (force * (target - tail) - drag * tailSpeed) * dt
    tail += tailSpeed * dt
  }
  const near = (at: number, speed: number) => Math.abs(target - at) < 0.2 && Math.abs(speed) < 6
  if (near(lead, leadSpeed) && near(tail, tailSpeed)) return rest(target)
  return { lead, tail, leadSpeed, tailSpeed, target, stuck }
}

/** Between a circle (2) and a square, so it reads as its own shape. */
const CORNER = 3.4
const STEPS = 18

/** The outline as an SVG path, centred on `middle`: two rounded ends with a neck between them. */
export function outline(drop: Drop, { width, height }: Size, middle: number): string {
  'worklet'
  const left = Math.min(drop.lead, drop.tail)
  const gap = Math.abs(drop.lead - drop.tail)
  const stretch = Math.min(gap / width, 1)
  const front = (height / 2) * (1 - 0.08 * stretch)
  const back = (height / 2) * (1 - 0.34 * stretch)
  const [leftEnd, rightEnd] = drop.lead < drop.tail ? [front, back] : [back, front]
  const pinch = 0.74 * stretch ** 2

  const top: [number, number][] = []
  // Even steps around each end, not along it, so its steep sides stay smooth.
  const end = (at: number, half: number, from: number, to: number) => {
    for (let i = 0; i <= STEPS; i++) {
      const angle = from + ((to - from) * i) / STEPS
      const x = Math.cos(angle)
      top.push([
        at + (Math.sign(x) * Math.abs(x) ** (2 / CORNER) * width) / 2,
        Math.abs(Math.sin(angle)) ** (2 / CORNER) * half,
      ])
    }
  }
  end(left, leftEnd, Math.PI, Math.PI / 2)
  if (gap > 0) {
    for (let i = 1; i < STEPS; i++) {
      const u = i / STEPS
      const ease = u * u * (3 - 2 * u)
      const half = leftEnd + (rightEnd - leftEnd) * ease
      top.push([left + gap * u, half * (1 - pinch * Math.sin(Math.PI * u) ** 2)])
    }
  }
  end(left + gap, rightEnd, Math.PI / 2, 0)

  const text = (sign: 1 | -1) => (point: [number, number]) =>
    `${point[0].toFixed(2)} ${(middle + sign * point[1]).toFixed(2)}`
  return `M${top.map(text(-1)).join('L')}L${top.reverse().map(text(1)).join('L')}Z`
}
