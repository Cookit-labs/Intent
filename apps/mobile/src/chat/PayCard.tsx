import { Pressable, StyleSheet, View } from 'react-native'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'

import { onGlass, useTheme } from '../theme'
import { BankLogo } from '../ui/BankLogo'
import { Button } from '../ui/Button'
import { Coin } from '../ui/Coin'
import { Glass } from '../ui/Glass'
import { Icon, ICONS } from '../ui/Icon'
import { PersonFace } from '../ui/PersonFace'
import { placeLabel } from '../ui/PlaceRow'
import { Text } from '../ui/Text'

import { optionsFor, type Option, type Pending } from './pay'

const RADIUS = 32

interface Props {
  pending: Pending
  /** Such as "10 USDC". */
  amount: string | undefined
  asset: string
  /** What the amount comes to, when that needs saying. */
  note: string | undefined
  onPick: (option: Option) => void
  onOther: () => void
}

/** Who a payment by name could go to. Picking a place only opens the payment, to be checked. */
export function PayCard({ pending: { pay, people }, amount, asset, note, onPick, onOther }: Props) {
  const theme = useTheme()
  const options = optionsFor(pay, people)
  const [first] = options
  const only = options.length === 1 ? first : undefined
  const person = people.length === 1 ? people[0] : undefined
  const bank = pay.into === 'bank'
  const name = person?.name ?? (people.length === 0 ? pay.who : undefined)
  return (
    <View style={styles.card}>
      <Light />
      <Glass radius={RADIUS} />
      {name === undefined ? null : (
        <View style={styles.who}>
          <PersonFace name={name} size={64} />
          <View style={styles.words}>
            <Text weight={700} numberOfLines={2} style={styles.name}>
              {name}
            </Text>
            <Text color={theme.muted} style={styles.detail}>
              {only !== undefined
                ? placeLabel(only.place)
                : options.length === 0
                  ? 'Not saved yet'
                  : `${options.length} places to pay`}
            </Text>
          </View>
          {only?.place.kind === 'bank' ? (
            <BankLogo code={only.place.code} name={only.place.bank} size={44} />
          ) : null}
        </View>
      )}
      {amount === undefined ? null : (
        <View style={styles.money}>
          <Text weight={300} adjustsFontSizeToFit numberOfLines={1} style={styles.sum}>
            {amount}
          </Text>
          <Coin code={asset} size={44} />
        </View>
      )}
      {note === undefined ? null : (
        <Text color={theme.muted} style={styles.note}>
          {note}
        </Text>
      )}
      {only !== undefined ? (
        <Button label="Continue" onPress={() => onPick(only)} />
      ) : (
        options.map((option, i) => (
          <Place
            key={i}
            option={option}
            named={person === undefined}
            onPress={() => onPick(option)}
          />
        ))
      )}
      <Button
        kind={options.length === 0 ? 'primary' : 'soft'}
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

/** Soft light behind the glass, so there is something to see through it. It fades before it ends. */
function Light() {
  const theme = useTheme()
  const strength = theme.dark ? 0.95 : 0.34
  return (
    <View pointerEvents="none" style={styles.light}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="high" cx="66%" cy="36%" rx="34%" ry="36%">
            <Stop offset="0" stopColor={theme.accent} stopOpacity={strength} />
            <Stop offset="1" stopColor={theme.accent} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="low" cx="32%" cy="68%" rx="32%" ry="32%">
            <Stop offset="0" stopColor={theme.accent} stopOpacity={strength * 0.75} />
            <Stop offset="1" stopColor={theme.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#high)" />
        <Rect width="100%" height="100%" fill="url(#low)" />
      </Svg>
    </View>
  )
}

/** One of several places. `named` when they belong to different people. */
function Place({
  option: { person, place },
  named,
  onPress,
}: {
  option: Option
  named: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  const label = placeLabel(place)
  const title = named ? person.name : place.kind === 'bank' ? place.bank : label
  const detail = named
    ? label
    : place.kind === 'bank'
      ? `••••${place.number.slice(-4)}, ${place.holder}`
      : undefined
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail === undefined ? title : `${title}. ${detail}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.place,
        { backgroundColor: onGlass(theme), opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {place.kind === 'bank' ? (
        <BankLogo code={place.code} name={place.bank} size={42} />
      ) : named ? (
        <PersonFace name={person.name} size={42} />
      ) : null}
      <View style={styles.words}>
        <Text weight={600} numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {detail === undefined ? null : (
          <Text color={theme.muted} numberOfLines={1} style={styles.detail}>
            {detail}
          </Text>
        )}
      </View>
      <Icon d={ICONS.chevron} size={16} color={theme.muted} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    padding: 20,
    gap: 14,
  },
  light: { position: 'absolute', top: -40, bottom: -40, left: -20, right: -20 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  money: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 4 },
  words: { flex: 1, gap: 1 },
  name: { fontSize: 24, lineHeight: 30, letterSpacing: -0.5 },
  title: { fontSize: 16, lineHeight: 22 },
  detail: { fontSize: 14, lineHeight: 20 },
  sum: { flex: 1, fontSize: 42, lineHeight: 50, letterSpacing: -1.4 },
  note: { fontSize: 14, lineHeight: 20, marginTop: -10 },
  place: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 66,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
})
