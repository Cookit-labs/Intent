import { router } from 'expo-router'
import { useState } from 'react'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { recipientKind } from '../money/recipient'
import {
  MAX_PERSON,
  named,
  placesOf,
  rename,
  without,
  type Person,
  type Place,
} from '../people/people'
import { usePeople } from '../people/usePeople'
import { BankFields, type BankAccount } from '../ui/BankFields'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Link } from '../ui/Link'
import { PersonFace } from '../ui/PersonFace'
import { PlaceRow } from '../ui/PlaceRow'
import { Row } from '../ui/Row'
import { Screen } from '../ui/Screen'
import { Sheet } from '../ui/Sheet'
import { Body, Headline } from '../ui/Text'

const count = (many: number, one: string, more: string) =>
  many === 0 ? [] : [`${many} ${many === 1 ? one : more}`]

const summary = ({ wallets, banks }: Person) =>
  [
    ...count(wallets.length, 'address', 'addresses'),
    ...count(banks.length, 'bank account', 'bank accounts'),
  ].join(', ')

/** Everybody saved on this phone, to pay, change or remove. */
export default function People() {
  const { people, ready, change, add } = usePeople()
  const [adding, setAdding] = useState<Place['kind']>()
  const [shown, setShown] = useState<string>()
  const person = people.find(({ id }) => id === shown)

  if (adding !== undefined) {
    return (
      <AddPerson
        kind={adding}
        people={people}
        onCancel={() => setAdding(undefined)}
        onSave={(name, place) => {
          add(name, place)
          setAdding(undefined)
        }}
      />
    )
  }
  return (
    <Screen
      back
      footer={
        <>
          <Button label="Add an address" disabled={!ready} onPress={() => setAdding('wallet')} />
          <Button
            kind="secondary"
            label="Add a bank account"
            disabled={!ready}
            onPress={() => setAdding('bank')}
          />
        </>
      }
    >
      <Headline light="people you" bold="pay." />
      {ready && people.length === 0 ? (
        <Body>Nobody yet. Save someone, then pay them by name here or in the chat.</Body>
      ) : null}
      {people.map((each) => (
        <Row
          key={each.id}
          leading={<PersonFace name={each.name} />}
          title={each.name}
          detail={summary(each)}
          onPress={() => setShown(each.id)}
        />
      ))}
      {person === undefined ? null : (
        <PersonSheet
          person={person}
          taken={(name) => {
            const other = named(people, name)
            return other !== undefined && other.id !== person.id
          }}
          onClose={() => setShown(undefined)}
          onRename={(name) => change((all) => rename(all, person.id, name))}
          onRemove={(place) => change((all) => without(all, person.id, place))}
        />
      )}
    </Screen>
  )
}

function PersonSheet({
  person,
  taken,
  onClose,
  onRename,
  onRemove,
}: {
  person: Person
  taken: (name: string) => boolean
  onClose: () => void
  onRename: (name: string) => void
  onRemove: (place: Place) => void
}) {
  const [name, setName] = useState(person.name)
  const clash = taken(name)
  const remove = (place: Place) =>
    Alert.alert(`Remove this from ${person.name}?`, 'You can save it again later.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => onRemove(place) },
    ])
  return (
    <Sheet title={person.name} onClose={onClose}>
      {(leave) => (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheet}>
          {placesOf(person).map((place, i) => (
            <View key={i}>
              <PlaceRow
                name={person.name}
                title={place.kind === 'wallet' ? 'Send to this address' : 'Send naira to this bank'}
                place={place}
                onPress={() =>
                  leave(() => {
                    onClose()
                    if (place.kind === 'wallet') {
                      router.push({ pathname: '/send', params: { to: place.to } })
                    } else {
                      router.push({
                        pathname: '/off-ramp',
                        params: {
                          bankCode: place.code,
                          bankName: place.bank,
                          account: place.number,
                        },
                      })
                    }
                  })
                }
              />
              <View style={styles.remove}>
                <Link label="Remove" onPress={() => remove(place)} />
              </View>
            </View>
          ))}
          <Field
            label="Name"
            value={name}
            onChangeText={setName}
            maxLength={MAX_PERSON}
            note={clash ? 'You already use this name for someone else.' : undefined}
          />
          <Button
            label="Save name"
            disabled={clash || name.trim() === '' || name.trim() === person.name}
            onPress={() =>
              leave(() => {
                onRename(name)
                onClose()
              })
            }
          />
        </ScrollView>
      )}
    </Sheet>
  )
}

function AddPerson({
  kind,
  people,
  onCancel,
  onSave,
}: {
  kind: Place['kind']
  people: Person[]
  onCancel: () => void
  onSave: (name: string, place: Place) => void
}) {
  const { session } = useAccount()
  const [name, setName] = useState('')
  const [to, setTo] = useState('')
  const [bank, setBank] = useState<BankAccount>({ account: '' })
  const [holder, setHolder] = useState<string>()
  const known = named(people, name)
  const address = to.trim()
  const own = address !== '' && address === session?.address

  const place: Place | undefined =
    kind === 'wallet'
      ? recipientKind(address) === undefined || own
        ? undefined
        : { kind, to: address }
      : bank.bank === undefined || holder === undefined
        ? undefined
        : { kind, code: bank.bank.code, bank: bank.bank.name, number: bank.account, holder }

  return (
    <Screen
      back
      footer={
        <>
          <Button
            label="Save"
            disabled={place === undefined || name.trim() === ''}
            onPress={() => {
              if (place !== undefined) onSave(known?.name ?? name, place)
            }}
          />
          <Button kind="secondary" label="Cancel" onPress={onCancel} />
        </>
      }
    >
      <Headline light="save" bold={kind === 'wallet' ? 'an address.' : 'a bank account.'} />
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        maxLength={MAX_PERSON}
        placeholder="Mom, Dio, my landlord"
        note={
          known === undefined ? undefined : `This adds to ${known.name}, who you already saved.`
        }
      />
      {kind === 'wallet' ? (
        <Field
          label="Address"
          value={to}
          onChangeText={setTo}
          autoCapitalize="none"
          placeholder="Address or name.xlm"
          note={
            own
              ? 'That is your own address.'
              : address !== '' && place === undefined
                ? "That isn't a full address or a .xlm name yet."
                : 'Stellar or Intent addresses only.'
          }
        />
      ) : (
        <BankFields value={bank} onChange={setBank} onHolder={setHolder} />
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  sheet: { gap: 14, paddingHorizontal: 20, paddingBottom: 6 },
  remove: { marginLeft: 60, marginTop: -6 },
})
