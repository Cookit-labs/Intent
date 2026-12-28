import { useCallback, useEffect, useRef, useState } from 'react'
import { Keyboard } from 'react-native'

import { money } from '../backend'
import type { Bank } from '../money/api'
import { useTask } from '../useTask'

import { BankLogo } from './BankLogo'
import { Button } from './Button'
import { Details } from './Details'
import { Field } from './Field'
import { Notice } from './Notice'
import { Row } from './Row'
import { SavedPlaces } from './SavedPlaces'
import { Body } from './Text'

export interface BankAccount {
  bank?: Bank
  account: string
}

interface Props {
  value: BankAccount
  onChange: (value: BankAccount) => void
  /** The name the bank gave for this account, or `undefined` until it has. */
  onHolder: (name: string | undefined) => void
  /** Offers the accounts already saved. */
  saved?: boolean
}

/** A Nigerian bank account: which bank, the number, and whose name is on it. */
export function BankFields({ value, onChange, onHolder, saved = false }: Props) {
  const setup = useTask()
  const naming = useTask()
  const [banks, setBanks] = useState<Bank[]>([])
  const [search, setSearch] = useState('')
  const [holder, setHolder] = useState<{ for: string; name: string }>()

  const { run: load } = setup
  const loadBanks = useCallback(() => load(async () => setBanks(await money.banks())), [load])
  useEffect(loadBanks, [loadBanks])

  const { bank, account } = value
  const lookup =
    bank !== undefined && /^\d{10}$/.test(account) ? `${bank.code} ${account}` : undefined
  const name = holder !== undefined && holder.for === lookup ? holder.name : undefined
  useEffect(() => onHolder(name), [name, onHolder])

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

  const found = banks.filter((b) => b.name.toLowerCase().includes(search.trim().toLowerCase()))

  if (bank === undefined) {
    return (
      <>
        <Field
          label="Bank"
          value={search}
          onChangeText={setSearch}
          placeholder={saved ? 'Search banks or saved names' : 'Search banks'}
        />
        {saved ? (
          <SavedPlaces
            kind="bank"
            search={search}
            onPick={({ code, bank: bankName, number }) =>
              onChange({ bank: { code, name: bankName }, account: number })
            }
          />
        ) : null}
        {found.map((b) => (
          <Row
            key={b.code}
            leading={<BankLogo code={b.code} name={b.name} />}
            title={b.name}
            onPress={() => onChange({ bank: b, account })}
          />
        ))}
        {banks.length > 0 && found.length === 0 ? <Body>No bank by that name.</Body> : null}
        {setup.problem === undefined ? null : (
          <>
            <Notice problem={setup.problem} />
            <Button kind="secondary" label="Try again" busy={setup.busy} onPress={loadBanks} />
          </>
        )}
      </>
    )
  }
  return (
    <>
      <Row
        leading={<BankLogo code={bank.code} name={bank.name} />}
        title={bank.name}
        detail="Tap to choose another bank"
        onPress={() => onChange({ account })}
      />
      <Field
        label="Account number"
        value={account}
        onChangeText={(next) => {
          const digits = next.replace(/\D/g, '')
          onChange({ bank, account: digits })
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
  )
}
