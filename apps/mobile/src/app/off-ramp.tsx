import { randomUUID } from 'expo-crypto'
import { useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Keyboard } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { Problem } from '../account/errors'
import { money } from '../backend'
import { coins, dollars, naira, parseAmount, toUnits } from '../money/amount'
import type { Bank, Order } from '../money/api'
import { Approve } from '../ui/Approve'
import { Button } from '../ui/Button'
import { Details } from '../ui/Details'
import { Done } from '../ui/Done'
import { Field } from '../ui/Field'
import { ICONS } from '../ui/Icon'
import { Notice } from '../ui/Notice'
import { Row } from '../ui/Row'
import { Screen } from '../ui/Screen'
import { Body, Headline } from '../ui/Text'
import { useTask } from '../useTask'

/** How long the provider holds an unpaid order, and its rate. */
const HOLD_MS = 10 * 60_000
const POLL_MS = 5_000
const SHOWN_BANKS = 8

export default function OffRamp() {
  const [order, setOrder] = useState<{ order: Order; until: number }>()
  const [paid, setPaid] = useState(false)
  // Kept here, so going back to change something doesn't clear the form.
  const given = useLocalSearchParams<{ amount?: string }>()
  const [form, setForm] = useState<Form>({ amount: given.amount ?? '', account: '' })

  if (order !== undefined && paid) return <Tracking first={order.order} />
  if (order !== undefined) {
    return (
      <Review
        order={order.order}
        until={order.until}
        onPaid={() => setPaid(true)}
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

interface Form {
  amount: string
  account: string
  bank?: Bank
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
  const setup = useTask()
  const naming = useTask()
  const ordering = useTask()
  const [banks, setBanks] = useState<Bank[]>([])
  const [rate, setRate] = useState<number>()
  const [search, setSearch] = useState('')
  const [holder, setHolder] = useState<{ for: string; name: string }>()
  // One key per distinct request, so trying again after a lost answer gets the same order back.
  const attempt = useRef<{ request: string; key: string } | undefined>(undefined)

  const { run: load } = setup
  const loadBanks = useCallback(
    () =>
      load(async () => {
        const [nextBanks, nextRate] = await Promise.all([money.banks(), money.rate()])
        setBanks(nextBanks)
        setRate(nextRate)
      }),
    [load]
  )
  useEffect(loadBanks, [loadBanks])

  const { bank, account } = form
  const lookup =
    bank !== undefined && /^\d{10}$/.test(account) ? `${bank.code} ${account}` : undefined
  const name = holder !== undefined && holder.for === lookup ? holder.name : undefined

  const { run: runName } = naming
  const findName = useCallback(
    () =>
      runName(async () => {
        if (bank === undefined || lookup === undefined) return
        setHolder({ for: lookup, name: await money.accountName(bank.code, account) })
      }),
    [runName, bank, account, lookup]
  )
  // Again when one lookup ends, because the number may have changed while it ran.
  const looking = naming.busy
  const lookedUp = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (lookup === undefined || looking || lookedUp.current === lookup) return
    lookedUp.current = lookup
    findName()
  }, [lookup, looking, findName])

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
  const found = banks.filter((b) => b.name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <Screen
      back
      footer={
        setup.problem !== undefined ? (
          <>
            <Notice problem={setup.problem} />
            <Button label="Try again" busy={setup.busy} onPress={loadBanks} />
          </>
        ) : (
          <>
            <Notice problem={ordering.problem} />
            <Button
              label="Review"
              busy={ordering.busy}
              disabled={name === undefined}
              onPress={() => ordering.run(review)}
            />
          </>
        )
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
      {bank === undefined ? (
        <>
          <Field label="Bank" value={search} onChangeText={setSearch} placeholder="Search banks" />
          {found.slice(0, SHOWN_BANKS).map((b) => (
            <Row
              key={b.code}
              icon={ICONS.bank}
              title={b.name}
              onPress={() => change({ ...form, bank: b })}
            />
          ))}
          {banks.length > 0 && found.length === 0 ? <Body>No bank by that name.</Body> : null}
        </>
      ) : (
        <>
          <Row
            icon={ICONS.bank}
            title={bank.name}
            detail="Tap to choose another bank"
            onPress={() => change({ amount: form.amount, account })}
          />
          <Field
            label="Account number"
            value={account}
            onChangeText={(next) => {
              const digits = next.replace(/\D/g, '')
              change({ ...form, account: digits })
              // Complete, so uncover the account name and the button.
              if (digits.length === 10) Keyboard.dismiss()
            }}
            keyboardType="number-pad"
            maxLength={10}
            placeholder="10 digits"
            note={naming.busy ? 'Checking the name on the account…' : undefined}
          />
          {name === undefined ? null : <Details rows={[{ label: 'Account name', value: name }]} />}
          {name === undefined && lookup !== undefined && naming.problem !== undefined ? (
            <>
              <Notice problem={naming.problem} />
              <Button
                kind="secondary"
                label="Check the name again"
                busy={naming.busy}
                onPress={findName}
              />
            </>
          ) : null}
        </>
      )}
    </Screen>
  )
}

function rowsFor(order: Order) {
  return [
    { label: 'You pay', value: coins(order.amount, 'USDC') },
    { label: 'They get', value: naira(order.amountNgn) },
    { label: 'Locked rate', value: `${naira(order.rate)} for a dollar` },
    { label: 'Account name', value: order.accountName },
    { label: 'Bank', value: `${order.bankName} ${order.accountMask}` },
  ]
}

function Review({
  order,
  until,
  onPaid,
  onEdit,
}: {
  order: Order
  until: number
  onPaid: () => void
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

function Tracking({ first }: { first: Order }) {
  const [order, setOrder] = useState(first)
  const over = order.status !== 'waiting' && order.status !== 'processing'
  const { id } = first
  useEffect(() => {
    if (over) return
    const timer = setInterval(() => {
      // One missed answer doesn't matter: the next is seconds away.
      money.order(id).then(setOrder, () => undefined)
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [id, over])

  return <Done {...TRACKING[order.status]} rows={rowsFor(order)} />
}

function refuse(message: string): Problem {
  return new Problem('refused', { message })
}
