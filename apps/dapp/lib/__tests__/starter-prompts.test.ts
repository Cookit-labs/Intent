import { describe, expect, it } from 'vitest'

import { chainTokenWord } from '../chains/parse-action'
import { readChainMessage } from '../chains/parse-sequence'
import { chainModule } from '../chains/registry'
import type { ChainWithActions } from '../chains/types'
import { parseSupplyOnlyIntent } from '../parse-compound'
import { parseIntent } from '../parse-intent'
import { starterPrompts } from '../starter-prompts'

const CHAINS: ChainWithActions[] = ['solana', 'sui', 'near', 'avalanche', 'monad']

describe('starter prompts', () => {
  it.each(CHAINS)('are all read on %s without a model, for a venue and tokens it has', (chain) => {
    const prompts = starterPrompts(chain)
    expect(prompts).toHaveLength(3)
    const chainApi = chainModule(chain)
    const symbols = chainApi?.tokens.map((token) => token.symbol)
    for (const prompt of prompts) {
      const read = readChainMessage(prompt, chain, chain)
      expect(read, prompt).toMatchObject({ kind: 'action' })
      if (read?.kind !== 'action') continue
      expect(symbols, prompt).toContain(chainTokenWord(read.action.tokenIn))
      const named = /\b(?:on|with) (.+)$/.exec(prompt)?.[1]
      if (named === undefined) continue
      const venue = chainApi?.venues.find((v) => v.name.toLowerCase().includes(named.toLowerCase()))
      expect(venue?.kinds, prompt).toContain(read.action.kind)
    }
  })

  it('are read on Stellar as the trades and deposit they say', () => {
    const [sell, buy, lend] = starterPrompts('stellar') as [string, string, string]
    const prices = { XLM: 0.2, USDC: 1 }
    expect(parseIntent(sell, prices).input).toMatchObject({ tokenIn: 'XLM', tokenOut: 'USDC' })
    expect(parseIntent(buy, prices).input).toMatchObject({ tokenIn: 'USDC', tokenOut: 'XLM' })
    expect(parseSupplyOnlyIntent(lend, ['XLM', 'USDC'])).toMatchObject({
      asset: 'USDC',
      amount: '5',
      venue: 'blend',
    })
  })

  it('offers nothing on a chain it has no prompts for', () => {
    expect(starterPrompts('arc')).toEqual([])
  })
})
