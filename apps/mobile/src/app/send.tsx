import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { useAccount } from '../account/AccountProvider'
import { Problem } from '../account/errors'
import { money } from '../backend'
import { coins, dollars, parseAmount, toUnits } from '../money/amount'
import type { Spend } from '../money/api'
import { recipientKind } from '../money/recipient'
import { Approve } from '../ui/Approve'
import { Button } from '../ui/Button'
import { Choices } from '../ui/Choices'
import { Details } from '../ui/Details'
import { Done } from '../ui/Done'
import { Field } from '../ui/Field'
import { Notice } from '../ui/Notice'
import { Screen } from '../ui/Screen'
import { Body, Headline } from '../ui/Text'
import { useAssets } from '../useAssets'
import { useTask } from '../useTask'

type Transfer = Extract<Spend, { action: 'transfer' }>

export default function Send() {
  const given = useLocalSearchParams<{ asset?: string; amount?: string; to?: string }>()
  const { session } = useAccount()
  const { busy, problem, run, clear } = useTask()
  const assets = ['USDC', ...useAssets()]
  const [asset, setAsset] = useState(given.asset ?? 'USDC')
  const [typed, setTyped] = useState(given.amount ?? '')
  const [to, setTo] = useState(given.to ?? '')
  const [memo, setMemo] = useState('')
  const [transfer, setTransfer] = useState<Transfer>()
  // The text that was looked up. The field can change while the answer is on its way.
  const [name, setName] = useState('')
  const [sent, setSent] = useState(false)

  async function review() {
    const amount = parseAmount(typed)
    if (amount === undefined) throw refuse('Enter an amount, for example 25 or 25.50.')
    if (
      asset === 'USDC' &&
      session?.balanceUsd !== undefined &&
      toUnits(amount) > toUnits(session.balanceUsd)
    ) {
      throw refuse(`You have ${dollars(session.balanceUsd)}, which is less than that.`)
    }
    const kind = recipientKind(to)
    if (kind === undefined) {
      throw refuse("That isn't a full address or a .xlm name. Check it for a typo.")
    }
    // The backend only looks up classic accounts. An Intent address was checked here, letter by letter.
    const found = kind === 'intent' ? { address: to.trim() } : await money.resolve(to.trim(), asset)
    if (found.address === session?.address) throw refuse('That is your own address.')
    const note = found.memo ?? (memo.trim() === '' ? undefined : memo.trim())
    setName(to.trim())
    setTransfer({
      action: 'transfer',
      asset,
      amount,
      to: found.address,
      ...(note === undefined ? {} : { memo: note, memoType: found.memoType ?? 'text' }),
    })
  }

  if (transfer !== undefined) {
    const typedName = name === transfer.to ? [] : [{ label: 'To', value: name }]
    const rows = [
      { label: 'You send', value: coins(transfer.amount, transfer.asset) },
      ...typedName,
      // In full: this is what gets paid, whatever the name says.
      { label: 'Address', value: transfer.to },
      ...(transfer.memo === undefined ? [] : [{ label: 'Memo', value: transfer.memo }]),
    ]
    if (sent) {
      return (
        <Done
          light="your money is"
          bold="sent."
          body="It usually lands in a few seconds."
          rows={rows}
        />
      )
    }
    return (
      <Screen
        back
        footer={
          <Approve
            spend={transfer}
            onDone={() => setSent(true)}
            onEdit={() => setTransfer(undefined)}
          />
        }
      >
        <Headline light="check it, then" bold="send." />
        <Body>Nobody can undo this once it is sent.</Body>
        <Details rows={rows} />
      </Screen>
    )
  }

  return (
    <Screen
      back
      footer={
        <>
          <Notice problem={problem} />
          <Button label="Review" busy={busy} onPress={() => run(review)} />
        </>
      }
    >
      <Headline light="send money" bold="to anyone." />
      <Choices
        options={assets.includes(asset) ? assets : [asset, ...assets]}
        value={asset}
        onChange={(next) => {
          clear()
          setAsset(next)
        }}
      />
      <Field
        label="Amount"
        value={typed}
        onChangeText={(next) => {
          clear()
          setTyped(next)
        }}
        keyboardType="decimal-pad"
        placeholder="0"
        note={
          asset === 'USDC' && session?.balanceUsd !== undefined
            ? `You have ${dollars(session.balanceUsd)}`
            : undefined
        }
      />
      <Field
        label="To"
        value={to}
        onChangeText={(next) => {
          clear()
          setTo(next)
        }}
        autoCapitalize="none"
        placeholder="Address or name.xlm"
        note="A Stellar address, a .xlm name, or the address another Intent user shared with you."
      />
      <Field
        label="Memo"
        value={memo}
        onChangeText={setMemo}
        maxLength={28}
        autoCapitalize="none"
        placeholder="Optional"
        note="Only if the receiver gave you one. Exchanges usually need it."
      />
    </Screen>
  )
}

function refuse(message: string): Problem {
  return new Problem('refused', { message })
}
