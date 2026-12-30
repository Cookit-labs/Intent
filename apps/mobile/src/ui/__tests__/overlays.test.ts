import { describe, expect, it, vi } from 'vitest'

import { createOverlays } from '../overlays'

describe('what is drawn over the screens', () => {
  it('keeps the newest on top, and one that redraws stays in its place', () => {
    const overlays = createOverlays<string>()
    overlays.put('a', 'first')
    overlays.put('b', 'second')
    overlays.put('a', 'first again')
    expect(overlays.all()).toEqual([
      ['a', 'first again'],
      ['b', 'second'],
    ])
  })

  it('tells who listens about each change, and gives the same list until the next one', () => {
    const overlays = createOverlays<string>()
    const heard = vi.fn()
    const stop = overlays.listen(heard)
    overlays.put('a', 'first')
    expect(overlays.all()).toBe(overlays.all())
    overlays.remove('a')
    expect(heard).toHaveBeenCalledTimes(2)
    expect(overlays.all()).toEqual([])
    stop()
    overlays.put('b', 'second')
    expect(heard).toHaveBeenCalledTimes(2)
  })
})
