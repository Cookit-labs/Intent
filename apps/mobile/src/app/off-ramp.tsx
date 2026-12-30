import { randomUUID } from 'expo-crypto'
import { useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Image, StyleSheet } from 'react-native'

import linq from '../../assets/apps/linq.webp'
import { useAccount } from '../account/AccountProvider'
import { Problem } from '../account/errors'
import { money } from '../backend'
import { dollars, naira, parseAmount, toUnits } from '../money/amount'
import type { Order } from '../money/api'
import { shortAddress } from '../money/recipient'
import type { Receipt } from '../money/spend'
import type { Place } from '../people/people'
import { Approve } from '../ui/Approve'
import { BankFields, type BankAccount } from '../ui/BankFields'
import { BankLogo } from '../ui/BankLogo'
import { Button } from '../ui/Button'
import { Details, type Detail } from '../ui/Details'
import { Done } from '../ui/Done'
import { Field } from '../ui/Field'
import { Notice } from '../ui/Notice'
import { PayoutSteps, PayoutSum } from '../ui/Payout'
import { SavePerson } from '../ui/SavePerson'
import { Screen } from '../ui/Screen'
import { Body, Headline } from '../ui/Text'
import { addressRows, txRows } from '../ui/explore'
import { useSendSounds, type SendSounds } from '../useSendSounds'
import { useTask } from '../useTask'

/** How long the provider holds an unpaid order, and its rate. */
const HOLD_MS = 10 * 60_000
const POLL_MS = 5_000

export default function OffRamp() {
  const sounds = useSendSounds()
  const [order, setOrder] = useState<{ order: Order; until: number }>()
  const [receipt, setReceipt] = useState<Receipt>()
  // Kept here, so going back to change something doesn't clear the form.
  const given = useLocalSearchParams<{
    amount?: string
    bankCode?: string
    bankName?: string
    account?: string
  }>()
  const [form, setForm] = useState<Form>({
    amount: given.amount ?? '',
    account: given.account ?? '',
    ...(given.bankCode === undefined
      ? {}
      : { bank: { code: given.bankCode, name: given.bankName ?? 'Bank' } }),
  })

  if (order !== undefined && receipt !== undefined) {
    const { bank, account } = form
    return (
      <Tracking
        first={order.order}
        hash={receipt.hash}
        sounds={sounds}
        place={
          bank === undefined
            ? undefined
            : {
                kind: 'bank',
                code: bank.code,
                bank: order.order.bankName,
                number: account,
                holder: order.order.accountName,
              }
        }
      />
    )
  }
  if (order !== undefined) {
    return (
      <Review
        order={order.order}
        until={order.until}
        sounds={sounds}
        onPaid={setReceipt}
        onEdit={() => setOrder(undefined)}
      />
    )
  }
  return (
    <BankForm
      form={form}
      onForm={setForm}
      onOrder={(next) => setOrder({ order: next, until: Date.now() + HOLD_MS })}
    />
  )
}

interface Form extends BankAccount {
  amount: string
}

function BankForm({
  form,
  onForm,
  onOrder,
}: {
  form: Form
  onForm: (form: Form) => void
  onOrder: (order: Order) => void
}) {
  const { session } = useAccount()
  const ordering = useTask()
  const [rate, setRate] = useState<number>()
  const [name, setName] = useState<string>()
  // One key per distinct request, so trying again after a lost answer gets the same order back.
  const attempt = useRef<{ request: string; key: string } | undefined>(undefined)

  useEffect(() => {
    // Only for the estimate. The order locks its own.
    money.rate().then(setRate, () => undefined)
  }, [])

  const { bank, account } = form

  async function review() {
    const amount = parseAmount(form.amount)
    if (amount === undefined) throw refuse('Enter an amount, for example 25 or 25.50.')
    if (session?.balanceUsd !== undefined && toUnits(amount) > toUnits(session.balanceUsd)) {
      throw refuse(`You have ${dollars(session.balanceUsd)}, which is less than that.`)
    }
    if (bank === undefined || name === undefined) {
      throw refuse('Choose a bank and enter the 10-digit account number.')
    }
    const address = session?.address
    if (address === undefined) throw new Problem('backend-down')

    const request = `${address} ${amount} ${bank.code} ${account}`
    if (attempt.current?.request !== request) attempt.current = { request, key: randomUUID() }
    try {
      const order = await money.createOrder({
        account: address,
        amountUsdc: Number(amount),
        bankCode: bank.code,
        accountNumber: account,
        idempotencyKey: attempt.current.key,
      })
      if (order.coin !== 'usdc' || toUnits(order.amount) > toUnits(amount)) {
        throw refuse('The payout asked for more than you entered, so we stopped it.')
      }
      onOrder(order)
    } catch (e) {
      // Refused, so this key is spent. A lost answer keeps it.
      if (e instanceof Problem && e.kind === 'refused') attempt.current = undefined
      throw e
    }
  }

  const change = (next: Form) => {
    ordering.clear()
    onForm(next)
  }

  const amount = parseAmount(form.amount)
  const estimate =
    rate === undefined
      ? undefined
      : amount === undefined
        ? `Today's rate is about ${naira(rate)} for a dollar.`
        : `About ${naira(Number(amount) * rate)}. The exact rate is locked on the next screen.`

  return (
    <Screen
      back
      footer={
        <>
          <Notice problem={ordering.problem} />
          <Button
            label="Review"
            busy={ordering.busy}
            disabled={name === undefined}
            onPress={() => ordering.run(review)}
          />
        </>
      }
    >
      <Headline light="dollars in," bold="naira out." />
      <Field
        label="Amount in USDC"
        value={form.amount}
        onChangeText={(next) => change({ ...form, amount: next })}
        keyboardType="decimal-pad"
        placeholder="0"
        note={estimate}
      />
      <BankFields
        saved
        value={form}
        onChange={(next) => change({ amount: form.amount, ...next })}
        onHolder={setName}
      />
    </Screen>
  )
}

function rowsFor(order: Order, hash?: string): Detail[] {
  return [
    { label: 'Rate', value: `${naira(order.rate)} for a dollar` },
    { label: 'Account name', value: order.accountName },
    {
      label: 'Bank',
      value: `${order.bankName} ${order.accountMask}`,
      mark: <BankLogo name={order.bankName} size={22} />,
    },
    {
      label: 'Paid out by',
      value: 'Linq',
      mark: <Image source={linq} accessible={false} style={styles.linq} />,
    },
    ...addressRows('Pays to', order.depositAddress),
    { label: 'Order', value: shortAddress(order.id) },
    ...txRows(order.paymentHash ?? hash),
  ]
}

function Review({
  order,
  until,
  sounds,
  onPaid,
  onEdit,
}: {
  order: Order
  until: number
  sounds: SendSounds
  onPaid: (receipt: Receipt) => void
  onEdit: () => void
}) {
  const [now, setNow] = useState(Date.now)
  // Stays true: a refusal after a lost answer doesn't say the first try failed.
  const [unsure, setUnsure] = useState(false)
  const onUnsure = useCallback(() => setUnsure(true), [])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`

  return (
    <Screen
      back
      footer={
        <Approve
          spend={{ action: 'offramp', orderId: order.id }}
          sounds={sounds}
          disabled={left === 0}
          onDone={onPaid}
          onEdit={onEdit}
          onUnsure={onUnsure}
        />
      }
    >
      <Headline light="check the name, then" bold="send." />
      <Body>
        {unsure
          ? 'This off-ramp may have gone through. Check your balance and Activity before you start another.'
          : left === 0
            ? 'Time is up, so this rate is gone. Go back to get a new one.'
            : `This rate is locked for ${clock}.`}
      </Body>
      <PayoutSum order={order} />
      <Details rows={rowsFor(order)} />
    </Screen>
  )
}

const TRACKING: Record<Order['status'], { light: string; bold: string; body: string }> = {
  waiting: {
    light: 'your naira is',
    bold: 'on its way.',
    body: 'Waiting for your dollars to arrive.',
  },
  processing: {
    light: 'your naira is',
    bold: 'on its way.',
    body: 'We have your dollars. The bank transfer is next. You can close this screen.',
  },
  paid: { light: 'your naira has', bold: 'landed.', body: 'The bank transfer is complete.' },
  expired: {
    light: 'this off-ramp',
    bold: 'ran out of time.',
    body: 'Your dollars did not arrive in time, so the payout was cancelled.',
  },
  failed: {
    light: 'the bank',
    bold: 'refused it.',
    body: 'The bank transfer failed. Your dollars are returned to your account.',
  },
}

function Tracking({
  first,
  hash,
  sounds,
  place,
}: {
  first: Order
  hash: string | undefined
  sounds: SendSounds
  place: Place | undefined
}) {
  const [order, setOrder] = useState(first)
  const over = order.status !== 'waiting' && order.status !== 'processing'
  const { id } = first
  const landed = order.status === 'paid'
  useEffect(() => {
    if (landed) sounds.sent()
    else sounds.land()
  }, [landed, sounds])
  useEffect(() => {
    if (over) return
    const timer = setInterval(() => {
      // One missed answer doesn't matter: the next is seconds away.
      money.order(id).then(setOrder, () => undefined)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [id, over])

  return (
    <Done
      {...TRACKING[order.status]}
      rows={rowsFor(order, hash)}
      top={
        <>
          {order.status === 'waiting' || order.status === 'processing' ? (
            <PayoutSteps status={order.status} />
          ) : null}
          <PayoutSum order={order} />
        </>
      }
    >
      {place === undefined ? null : <SavePerson place={place} />}
    </Done>
  )
}

function refuse(message: string): Problem {
  return new Problem('refused', { message })
}

const styles = StyleSheet.create({ linq: { width: 22, height: 22, borderRadius: 11 } })
