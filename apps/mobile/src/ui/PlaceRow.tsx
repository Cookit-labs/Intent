import { recipientKind, shortAddress } from '../money/recipient'
import type { Place } from '../people/people'

import { BankLogo } from './BankLogo'
import { PersonFace } from './PersonFace'
import { Row } from './Row'

/** An address short enough to read, or a name such as `ada.xlm` as it is. */
export const walletLabel = (to: string) => (recipientKind(to) === 'name' ? to : shortAddress(to))

/** Such as `Kuda ••••3344`. */
export const placeLabel = (place: Place): string =>
  place.kind === 'wallet' ? walletLabel(place.to) : `${place.bank} ••••${place.number.slice(-4)}`

/** One place a person can be paid, with their name on top. */
export function PlaceRow({
  name,
  title = name,
  place,
  end,
  onPress,
}: {
  name: string
  /** In place of their name. */
  title?: string
  place: Place
  end?: string
  onPress?: () => void
}) {
  return (
    <Row
      leading={
        place.kind === 'wallet' ? (
          <PersonFace name={name} />
        ) : (
          <BankLogo code={place.code} name={place.bank} />
        )
      }
      title={title}
      detail={placeLabel(place) + (place.kind === 'bank' ? `\n${place.holder}` : '')}
      {...(end === undefined ? {} : { end })}
      {...(onPress === undefined ? {} : { onPress })}
    />
  )
}
