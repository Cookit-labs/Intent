import { useState } from 'react'

import { Problem } from '../account/errors'
import { money } from '../backend'
import { coins, fromUnits, parseAmount } from '../money/amount'
import type { Quote } from '../money/api'
import { Approve } from '../ui/Approve'
import { Button } from '../ui/Button'
import { Choices } from '../ui/Choices'
import { Done } from '../ui/Done'
import { Field } from '../ui/Field'
import { Notice } from '../ui/Notice'
import { Screen } from '../ui/Screen'
import { SLIPPAGE_BPS, SwapDetails } from '../ui/SwapDetails'
import { Body, Headline } from '../ui/Text'
import { useAssets } from '../useAssets'
import { useTask } from '../useTask'

export default function Swap() {
  const { busy, problem, run, clear } = useTask()
  const assets = useAssets()
  const [asset, setAsset] = useState('XLM')
  const [typed, setTyped] = useState('')
  const [quote, setQuote] = useState<Quote>()
  const [done, setDone] = useState(false)

  if (quote !== undefined && done) {
    return (
      <Done
        light="your swap is"
        bold="done."
        body="Your balance updates in a few seconds."
        rows={[
          { label: 'You swapped', value: coins(fromUnits(quote.sendAmount), quote.from.code) },
          { label: 'You get about', value: coins(fromUnits(quote.destAmount), quote.to.code) },
        ]}
      />
    )
  }
  if (quote !== undefined) {
    return (
      <Screen
        back
        footer={
          <Approve
            spend={{ action: 'swap', quote, slippageBps: SLIPPAGE_BPS }}
            onDone={() => setDone(true)}
            onEdit={() => setQuote(undefined)}
          />
        }
      >
        <Headline light="check it, then" bold="swap." />
        <Body>
          If the price drops below the lowest amount, the swap stops and nothing is taken.
        </Body>
        <SwapDetails quote={quote} />
      </Screen>
    )
  }

  return (
    <Screen
      back
      footer={
        <>
          <Notice problem={problem} />
          <Button
            label="Get a price"
            busy={busy}
            onPress={() =>
              run(async () => {
                const amount = parseAmount(typed)
                if (amount === undefined) {
                  throw new Problem('refused', {
                    message: 'Enter an amount, for example 25 or 25.50.',
                  })
                }
                setQuote(await money.quote(asset, 'USDC', amount))
              })
            }
          />
        </>
      }
    >
      <Headline light="turn it into" bold="dollars." />
      <Body>Pick what to swap. You get USDC.</Body>
      <Choices
        options={assets}
        value={asset}
        onChange={(next) => {
          clear()
          setAsset(next)
        }}
      />
      <Field
        label={`Amount in ${asset}`}
        value={typed}
        onChangeText={(next) => {
          clear()
          setTyped(next)
        }}
        keyboardType="decimal-pad"
        placeholder="0"
        note="We compare the exchanges on Stellar and show you the best price."
      />
    </Screen>
  )
}
