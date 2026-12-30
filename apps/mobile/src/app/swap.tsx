import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { Problem, toProblem } from '../account/errors'
import { priceSwap } from '../backend'
import { atLeast, coins, fromUnits, parseAmount } from '../money/amount'
import type { Quote } from '../money/api'
import { choose, coinsOn, type ChainId, type Pair } from '../money/chains'
import { haveLine, tooMuch } from '../money/held'
import type { Receipt } from '../money/spend'
import { useTheme } from '../theme'
import { Approve } from '../ui/Approve'
import { Button } from '../ui/Button'
import { CoinSheet } from '../ui/CoinSheet'
import { Details } from '../ui/Details'
import { Done } from '../ui/Done'
import { Icon, ICONS } from '../ui/Icon'
import { Notice } from '../ui/Notice'
import { Amount, AmountInput, Have, Picked, place, Side } from '../ui/Side'
import { Stage } from '../ui/Stage'
import { SLIPPAGE_BPS, sourceName } from '../ui/SwapDetails'
import { txRows } from '../ui/explore'
import { useAssets } from '../useAssets'
import { useOpenChains } from '../useOpenChains'
import { useSendSounds } from '../useSendSounds'
import { useTask } from '../useTask'

/** Long enough that a price isn't asked for on every key. */
const PAUSE_MS = 450

/** Six decimals at most, for reading. What gets approved is never cut. */
const brief = (units: string) => {
  const [whole = '0', fraction = ''] = coins(fromUnits(units), '').trim().split('.')
  const short = fraction.slice(0, 6).replace(/0+$/, '')
  return short === '' ? whole : `${whole}.${short}`
}

export default function Swap() {
  const theme = useTheme()
  const { session, refreshAccount } = useAccount()
  const { open } = useOpenChains()
  const assets = useAssets()
  const { busy, problem, run, clear } = useTask()
  const [pair, setPair] = useState<Pair>({
    from: { chain: 'stellar', code: 'XLM' },
    to: { chain: 'stellar', code: 'USDC' },
  })
  const [typed, setTyped] = useState('')
  const [picking, setPicking] = useState<keyof Pair>()
  const [guess, setGuess] = useState<{ key: string; quote?: Quote; problem?: Problem }>()
  const [quote, setQuote] = useState<Quote>()
  const [receipt, setReceipt] = useState<Receipt>()
  const sounds = useSendSounds()
  const [held, setHeld] = useState(false)

  const { from, to } = pair
  const amount = parseAmount(typed)
  const key = `${amount ?? ''} ${place(from)} ${place(to)}`
  useEffect(() => {
    if (amount === undefined) return
    let gone = false
    const show = (next: { quote?: Quote; problem?: Problem }) => {
      if (!gone) setGuess({ key, ...next })
    }
    const timer = setTimeout(() => {
      priceSwap(pair, amount).then(
        (next) => show({ quote: next }),
        (e: unknown) => show({ problem: toProblem(e) })
      )
    }, PAUSE_MS)
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [key, pair, amount])
  const now = guess?.key === key && amount !== undefined ? guess : undefined

  const coinsOf = (chain: ChainId) => (chain === 'stellar' ? ['USDC', ...assets] : coinsOn(chain))
  const change = (next: Pair) => {
    clear()
    setPair(next)
  }

  if (quote !== undefined && receipt !== undefined) {
    return (
      <Done
        light="your swap is"
        bold="done."
        body="Your balance updates in a few seconds."
        rows={[
          { label: 'You swapped', value: coins(fromUnits(quote.sendAmount), place(from)) },
          { label: 'You get about', value: coins(fromUnits(quote.destAmount), place(to)) },
          { label: 'Swapped on', value: sourceName(quote.source) },
          ...txRows(receipt.hash),
        ]}
      />
    )
  }

  if (quote !== undefined) {
    return (
      <Stage
        title="Check your swap"
        // Then the screen is left through the router, which asks first: forgetting a payment that
        // may have gone through could pay twice.
        onBack={held ? undefined : () => setQuote(undefined)}
        top={
          <Side label="You swap" night>
            <Amount night>{coins(fromUnits(quote.sendAmount), '').trim()}</Amount>
            <Picked coin={from} night />
          </Side>
        }
        seam={
          <View style={[styles.turn, { backgroundColor: theme.surface }]}>
            <Icon d={ICONS.down} size={22} />
          </View>
        }
        footer={
          <Approve
            spend={{ action: 'swap', quote, slippageBps: SLIPPAGE_BPS }}
            sounds={sounds}
            onDone={(next) => {
              sounds.sent()
              setReceipt(next)
              refreshAccount().catch(() => undefined)
            }}
            onHold={setHeld}
            onEdit={() => setQuote(undefined)}
          />
        }
      >
        <Side label="You get about">
          <Amount>{coins(fromUnits(quote.destAmount), '').trim()}</Amount>
          <Picked coin={to} />
        </Side>
        <Details
          rows={[
            {
              label: 'Never less than',
              value: coins(fromUnits(atLeast(quote.destAmount, SLIPPAGE_BPS)), to.code),
            },
            { label: 'Swapped on', value: sourceName(quote.source) },
          ]}
        />
      </Stage>
    )
  }

  return (
    <>
      <Stage
        title="Swap"
        top={
          <Side label="You swap" night>
            <AmountInput
              label={`Amount in ${place(from)}`}
              value={typed}
              onChange={(next) => {
                clear()
                setTyped(next)
              }}
            />
            <Picked coin={from} night onPress={() => setPicking('from')} />
            <Have>
              {from.chain === 'stellar' ? haveLine(session?.coins, from.code) : undefined}
            </Have>
          </Side>
        }
        seam={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Turn the swap around"
            hitSlop={6}
            onPress={() => change({ from: to, to: from })}
            style={({ pressed }) => [
              styles.turn,
              { backgroundColor: theme.surface, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={styles.upright}>
              <Icon d={ICONS.swap} size={22} />
            </View>
          </Pressable>
        }
        footer={
          <>
            <Notice problem={problem ?? now?.problem} />
            <Button
              label="Review swap"
              busy={busy}
              disabled={typed.trim() === ''}
              onPress={() =>
                run(async () => {
                  if (amount === undefined) {
                    throw new Problem('refused', {
                      message: 'Enter an amount, for example 25 or 25.50.',
                    })
                  }
                  const short =
                    from.chain === 'stellar'
                      ? tooMuch(session?.coins, from.code, amount)
                      : undefined
                  if (short !== undefined) throw new Problem('refused', { message: short })
                  setQuote(await priceSwap(pair, amount))
                })
              }
            />
          </>
        }
      >
        <Side label="You get about">
          <Amount quiet={now?.quote === undefined}>
            {now?.quote === undefined ? '0' : brief(now.quote.destAmount)}
          </Amount>
          <Picked coin={to} onPress={() => setPicking('to')} />
        </Side>
      </Stage>
      {picking === undefined ? null : (
        <CoinSheet
          title={picking === 'from' ? 'Swap from' : 'Swap to'}
          value={pair[picking]}
          chains
          open={open}
          coinsOf={coinsOf}
          onClose={() => setPicking(undefined)}
          onPick={(coin) => {
            change(choose(pair, picking, coin))
            setPicking(undefined)
          }}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  turn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upright: { transform: [{ rotate: '90deg' }] },
})
