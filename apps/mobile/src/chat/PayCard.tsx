import { StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { PlaceRow } from '../ui/PlaceRow'
import { Text } from '../ui/Text'

import { optionsFor, type Option, type Pending } from './pay'

interface Props {
  pending: Pending
  /** What the amount comes to, when that needs saying. */
  note: string | undefined
  onPick: (option: Option) => void
  onOther: () => void
}

/** The places a payment by name could go. Picking one only opens the payment, to be checked. */
export function PayCard({ pending: { pay, people }, note, onPick, onOther }: Props) {
  const theme = useTheme()
  const options = optionsFor(pay, people)
  const bank = pay.into === 'bank'
  return (
    <View style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}>
      {options.map((option, i) => (
        <PlaceRow
          key={i}
          name={option.person.name}
          place={option.place}
          end="Use"
          onPress={() => onPick(option)}
        />
      ))}
      {note === undefined ? null : (
        <Text color={theme.muted} style={styles.note}>
          {note}
        </Text>
      )}
      <Button
        kind="secondary"
        label={
          options.length === 0
            ? bank
              ? 'Enter a bank account'
              : 'Enter an address'
            : bank
              ? 'Use another bank account'
              : 'Use another address'
        }
        onPress={onOther}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 24, padding: 16, gap: 12 },
  note: { fontSize: 14, lineHeight: 20 },
})
