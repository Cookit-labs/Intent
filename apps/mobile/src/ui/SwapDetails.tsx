import { atLeast, coins, fromUnits } from '../money/amount'
import type { Quote } from '../money/api'

import { Details } from './Details'

/** Half a percent, the web app's default. */
export const SLIPPAGE_BPS = 50

const SOURCES: Record<string, string> = {
  horizon: 'Stellar DEX',
  soroswap: 'Soroswap',
  aquarius: 'Aquarius',
  'soroswap-aggregator': 'Soroswap Aggregator',
  phoenix: 'Phoenix',
}

export const sourceName = (source: string): string => SOURCES[source] ?? source

export function SwapDetails({ quote }: { quote: Quote }) {
  const least = atLeast(quote.destAmount, SLIPPAGE_BPS)
  return (
    <Details
      rows={[
        { label: 'You swap', value: coins(fromUnits(quote.sendAmount), quote.from.code) },
        { label: 'You get about', value: coins(fromUnits(quote.destAmount), quote.to.code) },
        { label: 'Never less than', value: coins(fromUnits(least), quote.to.code) },
        { label: 'Swapped on', value: sourceName(quote.source) },
      ]}
    />
  )
}
