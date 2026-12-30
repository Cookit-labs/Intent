import { getStringAsync } from 'expo-clipboard'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { recipientKind, shortAddress } from '../money/recipient'
import { ownerOf } from '../people/people'
import { usePeople } from '../people/usePeople'
import { useTheme } from '../theme'

import { Avatar } from './Avatar'
import { Icon, ICONS } from './Icon'
import { Text } from './Text'

interface Props {
  value: string
  onChange: (next: string) => void
  /** The person's own address, which can't be paid. */
  own: string | undefined
}

/** Who gets the money, typed or pasted, and whether it reads as somebody. */
export function RouteField({ value, onChange, own }: Props) {
  const theme = useTheme()
  const to = value.trim()
  const kind = recipientKind(to)
  const { people } = usePeople()
  const owner = ownerOf(people, { kind: 'wallet', to })
  const paste = () =>
    void getStringAsync().then(
      (text) => {
        if (text.trim() !== '') onChange(text.trim())
      },
      () => undefined
    )
  return (
    <View style={styles.field}>
      <Text weight={500} style={styles.label}>
        To
      </Text>
      <View style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <TextInput
          accessibilityLabel="To"
          value={value}
          onChangeText={onChange}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Name, address or name.xlm"
          placeholderTextColor={theme.muted}
          selectionColor={theme.accent}
          style={[styles.input, { color: theme.text }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={value === '' ? 'Paste' : 'Clear'}
          hitSlop={6}
          onPress={value === '' ? paste : () => onChange('')}
          style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text weight={600} color={theme.icon} maxFontSizeMultiplier={1.3} style={styles.press}>
            {value === '' ? 'Paste' : 'Clear'}
          </Text>
        </Pressable>
      </View>
      {kind === undefined || to === own ? null : (
        <View
          accessible
          accessibilityLiveRegion="polite"
          style={[styles.found, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <Avatar address={to} size={40} />
          <View style={styles.words}>
            <Text weight={600} numberOfLines={1} style={styles.name}>
              {owner?.name ?? (kind === 'name' ? to : shortAddress(to))}
            </Text>
            <Text color={theme.muted} style={styles.note}>
              {owner !== undefined
                ? kind === 'name'
                  ? to
                  : shortAddress(to)
                : kind === 'name'
                  ? 'We look up its address next'
                  : kind === 'intent'
                    ? 'Intent address'
                    : 'Stellar address'}
            </Text>
          </View>
          {kind === 'name' ? null : <Icon d={ICONS.check} size={18} />}
        </View>
      )}
      <Text color={theme.muted} style={styles.note}>
        Stellar or Intent addresses only. Don&apos;t use an exchange address that needs a memo:
        Intent can&apos;t send one yet.
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  field: { gap: 10 },
  label: { fontSize: 15 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 16,
    paddingLeft: 16,
  },
  input: { flex: 1, paddingVertical: 12, fontFamily: 'Inter_500Medium', fontSize: 17 },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  press: { fontSize: 15, lineHeight: 21 },
  found: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  words: { flex: 1, gap: 1 },
  name: { fontSize: 16, lineHeight: 22 },
  note: { fontSize: 13, lineHeight: 19 },
})
