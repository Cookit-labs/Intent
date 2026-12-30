import { Image, Pressable, StyleSheet, View } from 'react-native'

import { CHAINS, type ChainId } from '../money/chains'
import { useTheme } from '../theme'

import { CHAIN_LOGOS } from './Coin'
import { Text } from './Text'

interface Props {
  /** The chosen one, when there is a choice to show. */
  value?: ChainId
  onChange: (chain: ChainId) => void
  /** Where the person has an account. The rest are shown, but dimmed. */
  open: readonly ChainId[]
  /** On the dark picture. */
  night?: boolean
}

/** Every blockchain in one line, by its own logo. */
export function Chains({ value, onChange, open, night = false }: Props) {
  const theme = useTheme()
  const text = night ? '#ffffff' : theme.text
  const quiet = night ? '#c3c5d0' : theme.muted
  return (
    <View style={styles.row}>
      {CHAINS.map(({ id, name }) => {
        const selected = id === value
        const ready = open.includes(id)
        return (
          <Pressable
            key={id}
            accessibilityRole={value === undefined ? 'button' : 'radio'}
            accessibilityLabel={ready ? name : `${name}, not open yet`}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(id)}
            style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}
          >
            <View style={[styles.ring, { borderColor: selected ? text : 'transparent' }]}>
              <Image
                source={CHAIN_LOGOS[id]}
                accessible={false}
                style={[
                  styles.logo,
                  { borderColor: night ? 'rgba(255,255,255,0.22)' : theme.border },
                  ready ? null : styles.closed,
                ]}
              />
            </View>
            <Text
              weight={selected ? 600 : 400}
              color={selected ? text : quiet}
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
              style={styles.name}
            >
              {name}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginHorizontal: -8 },
  item: { flex: 1, alignItems: 'center', gap: 6 },
  ring: { borderWidth: 2, borderRadius: 27, padding: 3 },
  logo: { width: 44, height: 44, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth },
  closed: { opacity: 0.4 },
  name: { fontSize: 11.5, lineHeight: 17, letterSpacing: -0.2 },
})
