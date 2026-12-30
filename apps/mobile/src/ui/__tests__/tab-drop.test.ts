import { describe, expect, it } from 'vitest'

import { isStill, outline, pull, rest, step, type Drop } from '../tab-drop'

const SIZE = { width: 64, height: 52 }

/** Every x and y the outline passes through. */
function points(drop: Drop) {
  const numbers = (outline(drop, SIZE, 30).match(/-?\d+(\.\d+)?/g) ?? []).map(Number)
  return numbers.flatMap((x, i) => (i % 2 === 0 ? [{ x, y: numbers[i + 1] ?? NaN }] : []))
}
const span = (values: number[]) => [Math.min(...values), Math.max(...values)]

function run(drop: Drop, ms: number, frame = 16) {
  let next = drop
  for (let t = 0; t < ms; t += frame) next = step(next, frame)
  return next
}

describe('the drop behind the open tab', () => {
  it('rests centred on its tab, at its own size', () => {
    const all = points(rest(100))
    expect(span(all.map(({ x }) => x))).toEqual([68, 132])
    expect(span(all.map(({ y }) => y))).toEqual([4, 56])
  })

  it('stretches first, with its back still stuck to the old tab', () => {
    const drop = run(pull(rest(100), 180), 96)
    expect(drop.lead - 100).toBeGreaterThan(30)
    expect(drop.tail - 100).toBeLessThan(8)
  })

  it('thins into a neck while it is stretched', () => {
    const drop = { ...rest(100), lead: 180, target: 180 }
    const neck = points(drop).filter(({ x }) => Math.abs(x - 140) < 5)
    expect(neck.length).toBeGreaterThan(0)
    for (const { y } of neck) expect(Math.abs(y - 30)).toBeLessThan(SIZE.height / 4)
  })

  it('closes up smoothly, with no nick left in its side', () => {
    const drop = { ...rest(100), lead: 106 }
    const middle = points(drop).filter(({ x, y }) => x > 100 && x < 106 && y < 30)
    for (const { y } of middle) expect(y).toBeLessThan(5)
  })

  it.each([180, 420, 20])('settles exactly on the tab at %d, in under a second', (to) => {
    const drop = run(pull(rest(100), to), 900)
    expect(isStill(drop)).toBe(true)
    expect(drop).toEqual(rest(to))
  })

  it('turns round from where it is when another tab is tapped', () => {
    const moving = run(pull(rest(100), 420), 100)
    const turned = pull(moving, 20)
    expect(turned).toMatchObject({ lead: moving.lead, tail: moving.tail })
    expect(run(turned, 900)).toEqual(rest(20))
  })

  it('keeps its pace on a slow phone', () => {
    expect(isStill(run(pull(rest(100), 420), 900, 90))).toBe(true)
  })

  it('does not fly off after a long pause between frames', () => {
    const drop = step(pull(rest(100), 180), 5000)
    expect(drop.lead).toBeLessThan(220)
    expect(run(drop, 900)).toEqual(rest(180))
  })
})
