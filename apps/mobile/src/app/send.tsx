import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { Problem } from '../account/errors'
import { money } from '../backend'
import { useMarket } from '../home/useMarket'
import { coins, dollars, fromUnits, parseAmount, toUnits } from '../money/amount'
import type { Spend } from '../money/api'
import type { ChainId, Coin } from '../money/chains'
import { FEE_RATE, feeLabel, feeOn } from '../money/fee'
import { recipientKind } from '../money/recipient'
import type { Receipt } from '../money/spend'
import { worth } from '../money/worth'
import { ownerOf } from '../people/people'
import { usePeople } from '../people/usePeople'
import { useTheme } from '../theme'
import { Approve } from '../ui/Approve'
import { Button } from '../ui/Button'
import { CoinSheet } from '../ui/CoinSheet'
import { Notice } from '../ui/Notice'
import { ReviewRows } from '../ui/ReviewRows'
import { RouteCard } from '../ui/RouteCard'
import { RouteField } from '../ui/RouteField'
import { SavedPlaces } from '../ui/SavedPlaces'
import { Sent, SentSoon } from '../ui/Sent'
import { Amount, AmountInput, Have, Picked, Side } from '../ui/Side'
import { Stage } from '../ui/Stage'
import { Text } from '../ui/Text'
import { useAssets } from '../useAssets'
import { useSendSounds } from '../useSendSounds'
import { useTask } from '../useTask'

/** The only blockchain a payment can leave from today. */
const SENDABLE: readonly ChainId[] = ['stellar']

type Transfer = Extract<Spend, { action: 'transfer' }>

export default function Send() {
  const given = useLocalSearchParams<{ asset?: string; amount?: string; to?: string }>()
  const theme = useTheme()
  const sounds = useSendSounds()
  const { session, refreshAccount } = useAccount()
  const { market } = useMarket()
  const { busy, problem, run, clear } = useTask()
  const codes = ['USDC', ...useAssets()]
  const [asset, setAsset] = useState(given.asset ?? 'USDC')
  const [typed, setTyped] = useState(given.amount ?? '')
  const [to, setTo] = useState(given.to ?? '')
  const [transfer, setTransfer] = useState<Transfer>()
  // The text that was looked up. The field can change while the answer is on its way.
  const [name, setName] = useState('')
  const [receipt, setReceipt] = useState<Receipt>()
  const [held, setHeld] = useState(false)
  const [picking, setPicking] = useState(false)
  const coin: Coin = { chain: 'stellar', code: asset }
  const { people } = usePeople()
  const owner = [name, transfer?.to ?? '']
    .map((place) => ownerOf(people, { kind: 'wallet', to: place }))
    .find((person) => person !== undefined)
  const typedName = owner?.name ?? (name === transfer?.to ? undefined : name)

  async function review() {
    const amount = parseAmount(typed)
    if (amount === undefined) throw refuse('Enter an amount, for example 25 or 25.50.')
    if (asset === 'USDC' && session?.balanceUsd !== undefined) {
      const { fee, total } = feeOn(amount)
      const held = toUnits(session.balanceUsd)
      if (toUnits(amount) > held) {
        throw refuse(`You have ${dollars(session.balanceUsd)}, which is less than that.`)
      }
      if (toUnits(total) > held) {
        throw refuse(
          `With the ${coins(fee, asset)} fee that comes to ${coins(total, asset)}, and you have ${dollars(session.balanceUsd)}. Send a little less.`
        )
      }
    }
    const kind = recipientKind(to)
    if (kind === undefined) {
      throw refuse("That isn't a full address or a .xlm name. Check it for a typo.")
    }
    // The backend only looks up classic accounts. An Intent address was checked here, letter by letter.
    const found = kind === 'intent' ? { address: to.trim() } : await money.resolve(to.trim(), asset)
    if (found.address === session?.address) throw refuse('That is your own address.')
    // Stellar refuses a memo on a payment from a smart account. Sent without it, the money would
    // reach the exchange with nothing to say whose it is.
    if (found.memo !== undefined) {
      throw refuse("That address needs a memo, and Intent can't send one yet. Nothing was sent.")
    }
    setName(to.trim())
    setTransfer({ action: 'transfer', asset, amount, to: found.address })
  }

  if (transfer !== undefined && receipt !== undefined) {
    return (
      <Sent
        amount={transfer.amount}
        asset={transfer.asset}
        worth={worth(transfer.amount, transfer.asset, market)}
        name={typedName}
        address={transfer.to}
        saveAs={name}
        hash={receipt.hash}
        sounds={sounds}
      />
    )
  }

  if (transfer !== undefined) {
    const { fee, total } = feeOn(transfer.amount)
    const left =
      transfer.asset === 'USDC' && session?.balanceUsd !== undefined
        ? dollars(fromUnits(toUnits(session.balanceUsd) - toUnits(total)))
        : undefined
    return (
      <Stage
        title="Check your payment"
        // Then the screen is left through the router, which asks first: forgetting a payment that
        // may have gone through could pay twice.
        onBack={held ? undefined : () => setTransfer(undefined)}
        top={
          <Side label="You send" night>
            <Amount night>{coins(transfer.amount, '').trim()}</Amount>
            <Have>{worth(transfer.amount, transfer.asset, market)}</Have>
            <Picked coin={coin} night />
          </Side>
        }
        footer={
          <Approve
            spend={transfer}
            swipe={{
              label: coins(transfer.amount, transfer.asset),
              coin: transfer.asset,
            }}
            sounds={sounds}
            onDone={(next) => {
              setReceipt(next)
              refreshAccount().catch(() => undefined)
            }}
            onHold={setHeld}
            onEdit={() => setTransfer(undefined)}
          />
        }
      >
        <RouteCard from={session?.address} name={typedName} to={transfer.to} />
        <ReviewRows
          rows={[
            { label: 'Fee', note: FEE_RATE, value: feeLabel(fee, transfer.asset) },
            { label: 'Total', value: coins(total, transfer.asset), strong: true },
            { label: 'Arrives', value: 'In a few seconds' },
            ...(left === undefined ? [] : [{ label: 'Balance after', value: left }]),
          ]}
        />
        <Text color={theme.muted} style={styles.warning}>
          Nobody can undo this once it is sent.
        </Text>
        <SentSoon asset={transfer.asset} />
      </Stage>
    )
  }

  return (
    <>
      <Stage
        title="Send"
        top={
          <Side label="You send" night>
            <AmountInput
              label={`Amount in ${asset}`}
              value={typed}
              onChange={(next) => {
                clear()
                setTyped(next)
              }}
            />
            <Picked coin={coin} night onPress={() => setPicking(true)} />
            <Have>
              {asset !== 'USDC'
                ? worth(parseAmount(typed) ?? '0', asset, market)
                : session?.balanceUsd === undefined
                  ? undefined
                  : `You have ${dollars(session.balanceUsd)}`}
            </Have>
          </Side>
        }
        footer={
          <>
            <Notice problem={problem} />
            <Button
              label="Review"
              busy={busy}
              disabled={typed.trim() === '' || to.trim() === ''}
              onPress={() => run(review)}
            />
          </>
        }
      >
        <RouteField
          value={to}
          onChange={(next) => {
            clear()
            setTo(next)
          }}
          own={session?.address}
        />
        {recipientKind(to) === undefined ? (
          <SavedPlaces
            kind="wallet"
            search={to}
            onPick={(place) => {
              clear()
              setTo(place.to)
            }}
          />
        ) : null}
      </Stage>
      {picking ? (
        <CoinSheet
          title="Choose a coin"
          value={coin}
          open={SENDABLE}
          coinsOf={() => (codes.includes(asset) ? codes : [asset, ...codes])}
          onClose={() => setPicking(false)}
          onPick={({ code }) => {
            clear()
            setAsset(code)
            setPicking(false)
          }}
        />
      ) : null}
    </>
  )
}

function refuse(message: string): Problem {
  return new Problem('refused', { message })
}

const styles = StyleSheet.create({
  warning: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
})
