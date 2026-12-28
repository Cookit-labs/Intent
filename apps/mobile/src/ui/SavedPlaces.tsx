import { matching, placesOf, type Place } from '../people/people'
import { usePeople } from '../people/usePeople'

import { PlaceRow } from './PlaceRow'
import { Section } from './Section'

/** The saved people who can be paid this way, narrowed by what is typed. */
export function SavedPlaces<Kind extends Place['kind']>({
  kind,
  search,
  onPick,
}: {
  kind: Kind
  search: string
  onPick: (place: Extract<Place, { kind: Kind }>) => void
}) {
  const { people } = usePeople()
  const shown = (search.trim() === '' ? people : matching(people, search)).flatMap((person) =>
    placesOf(person)
      .filter((place): place is Extract<Place, { kind: Kind }> => place.kind === kind)
      .map((place) => ({ person, place }))
  )
  if (shown.length === 0) return null
  return (
    <Section title="Saved">
      {shown.map(({ person, place }, i) => (
        <PlaceRow
          key={`${person.id} ${i}`}
          name={person.name}
          place={place}
          onPress={() => onPick(place)}
        />
      ))}
    </Section>
  )
}
