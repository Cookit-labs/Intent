import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { cleanName, DEFAULT_NAME, MAX_NAME, nameKey } from '../account/wallet-name'
import { useSaved } from '../useSaved'

import { Button } from './Button'
import { Field } from './Field'
import { Icon, ICONS } from './Icon'
import { Sheet } from './Sheet'
import { Text } from './Text'

/** What the person calls this wallet. Pressing it changes it. Goes on a dark picture. */
export function WalletName({ big = false }: { big?: boolean }) {
  const { session } = useAccount()
  const [saved, setSaved] = useSaved(nameKey(session?.address))
  const [editing, setEditing] = useState(false)
  const name = saved || DEFAULT_NAME
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}. Change the name of this wallet`}
        hitSlop={8}
        onPress={() => setEditing(true)}
        style={({ pressed }) => [styles.name, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text
          weight={600}
          color="#ffffff"
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
          style={big ? styles.big : styles.text}
        >
          {name}
        </Text>
        <Icon d={ICONS.edit} size={big ? 17 : 13} color="#d9dae2" />
      </Pressable>
      {editing ? (
        <Rename
          name={saved ?? ''}
          onClose={() => setEditing(false)}
          onSave={(next) => {
            setSaved(cleanName(next))
            setEditing(false)
          }}
        />
      ) : null}
    </>
  )
}

function Rename({
  name,
  onClose,
  onSave,
}: {
  name: string
  onClose: () => void
  onSave: (name: string) => void
}) {
  const [typed, setTyped] = useState(name)
  return (
    <Sheet title="Name your wallet" onClose={onClose}>
      {(leave) => {
        const done = () => leave(() => onSave(typed))
        return (
          <View style={styles.form}>
            <Field
              label="Name"
              value={typed}
              onChangeText={setTyped}
              maxLength={MAX_NAME}
              placeholder={DEFAULT_NAME}
              note="Only you see this."
              autoFocus
              returnKeyType="done"
              onSubmitEditing={done}
            />
            <Button label="Save name" onPress={done} />
          </View>
        )
      }}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  name: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42 },
  text: { flexShrink: 1, fontSize: 16, lineHeight: 22, letterSpacing: -0.2 },
  big: { flexShrink: 1, fontSize: 24, lineHeight: 31, letterSpacing: -0.5 },
  form: { gap: 18, paddingHorizontal: 20, paddingBottom: 6 },
})
