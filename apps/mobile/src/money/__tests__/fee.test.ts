import { describe, expect, it } from 'vitest'

import { feeOn } from '../fee'

describe('fee', () => {
  it('goes on top, so the other person gets the whole amount', () => {
    expect(feeOn('50', 25)).toEqual({ fee: '0.125', total: '50.125' })
  })

  it('never rounds up, down to the last decimal', () => {
    expect(feeOn('0.0000399', 25)).toEqual({ fee: '0', total: '0.0000399' })
    expect(feeOn('0.00004', 25)).toEqual({ fee: '0.0000001', total: '0.0000401' })
  })
})
