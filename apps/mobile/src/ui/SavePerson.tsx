import { useState } from 'react'
import { ScrollView, StyleSheet } from 'react-native'

import { MAX_PERSON, named, ownerOf, type Person, type Place } from '../people/people'
import { usePeople } from '../people/usePeople'
import { useTheme } from '../theme'

import { Button } from './Button'
import { Field } from './Field'
import { Link } from './Link'
import { PersonFace } from './PersonFace'
import { Row } from './Row'
import { Sheet } from './Sheet'
import { Text } from './Text'

/** Saves where money just went under a name, or says who it is already saved under. */
export function SavePerson({ place, suggest = '' }: { place: Place; suggest?: string }) {
  const theme = useTheme()
  const { people, ready, add } = usePeople()
  const [naming, setNaming] = useState(false)
  if (!ready) return null
  const owner = ownerOf(people, place)
  if (owner !== undefined) {
    return (
      <Text accessibilityLiveRegion="polite" color={theme.muted} style={styles.saved}>
        {`Saved under ${owner.name}`}
      </Text>
    )
  }
  return (
    <>
      <Link label="Save for next time" onPress={() => setNaming(true)} />
      {naming ? (
        <NameSheet
          people={people}
          suggest={suggest}
          onClose={() => setNaming(false)}
          onSave={(name) => {
            add(name, place)
            setNaming(false)
          }}
        />
      ) : null}
    </>
  )
}

function NameSheet({
  people,
  suggest,
  onClose,
  onSave,
}: {
  people: Person[]
  suggest: string
  onClose: () => void
  onSave: (name: string) => void
}) {
  const [typed, setTyped] = useState(suggest)
  const known = named(people, typed)
  return (
    <Sheet title="Who is this?" onClose={onClose}>
      {(leave) => {
        const done = (name: string) => leave(() => onSave(name))
        return (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
            <Field
              label="Name"
              value={typed}
              onChangeText={setTyped}
              maxLength={MAX_PERSON}
              placeholder="Mom, Dio, my landlord"
              note={
                known === undefined
                  ? 'You can use this name in the chat, like "send Mom $25".'
                  : `This adds to ${known.name}, who you already saved.`
              }
              autoFocus
            />
            <Button
              label="Save"
              disabled={typed.trim() === ''}
              onPress={() => done(known?.name ?? typed)}
            />
            {people.length === 0 ? null : (
              <Text weight={600} style={styles.or}>
                Or add to someone you saved
              </Text>
            )}
            {people.map((person) => (
              <Row
                key={person.id}
                leading={<PersonFace name={person.name} />}
                title={person.name}
                onPress={() => done(person.name)}
              />
            ))}
          </ScrollView>
        )
      }}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  saved: { fontSize: 14, lineHeight: 20 },
  form: { gap: 16, paddingHorizontal: 20, paddingBottom: 6 },
  or: { fontSize: 15, lineHeight: 21, marginTop: 6 },
})
