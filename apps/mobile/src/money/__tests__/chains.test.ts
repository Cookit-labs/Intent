import { describe, expect, it } from 'vitest'

import { choose, findCoins, type Pair } from '../chains'

const pair: Pair = {
  from: { chain: 'stellar', code: 'XLM' },
  to: { chain: 'stellar', code: 'USDC' },
}

describe('choosing a swap', () => {
  it('changes one side', () => {
    expect(choose(pair, 'from', { chain: 'avalanche', code: 'USDC' })).toEqual({
      from: { chain: 'avalanche', code: 'USDC' },
      to: pair.to,
    })
  })

  it('never swaps a coin for itself', () => {
    const turned = { from: pair.to, to: pair.from }
    expect(choose(pair, 'from', pair.to)).toEqual(turned)
    expect(choose(pair, 'to', pair.from)).toEqual(turned)
  })
})

describe('searching coins', () => {
  const codes = ['USDC', 'XLM', 'USDT', 'SHX']

  it('finds a code or a name, however it is typed', () => {
    expect(findCoins(codes, ' lumens ')).toEqual(['XLM'])
    expect(findCoins(codes, 'teth')).toEqual(['USDT'])
    expect(findCoins(codes, '')).toEqual(codes)
    expect(findCoins(codes, 'doge')).toEqual([])
  })

  it('puts what starts with it first', () => {
    expect(findCoins(['USDC', 'CO', 'SHX'], 'co')).toEqual(['CO', 'USDC'])
  })
})
