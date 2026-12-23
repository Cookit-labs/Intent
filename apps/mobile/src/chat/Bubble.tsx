import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'
import { Text } from '../ui/Text'

/** One side of the conversation, shaped like the web app's: the corner nearest the speaker is tucked. */
export function Bubble({
  mine = false,
  wide = false,
  children,
}: {
  mine?: boolean
  wide?: boolean
  children: ReactNode
}) {
  const theme = useTheme()
  return (
    <View
      style={[
        styles.bubble,
        mine
          ? [styles.mine, { backgroundColor: theme.bubbleMe }]
          : [
              styles.theirs,
              { backgroundColor: theme.bubbleAgent, borderColor: theme.bubbleBorder },
            ],
        wide ? styles.wide : null,
      ]}
    >
      {children}
    </View>
  )
}

export function Said({ mine = false, children }: { mine?: boolean; children: string }) {
  const theme = useTheme()
  return (
    <Text color={mine ? theme.onBubbleMe : theme.onBubbleAgent} style={styles.text}>
      {children}
    </Text>
  )
}

/** A quiet note from the room, centred. */
export function Pill({ children }: { children: string }) {
  const theme = useTheme()
  return (
    <View style={[styles.pill, { backgroundColor: theme.surface }]}>
      <Text color={theme.muted} style={styles.note}>
        {children}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  bubble: {
    maxWidth: '85%',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
  },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: 6, borderWidth: 1 },
  wide: { maxWidth: '100%', flexShrink: 1, flexGrow: 1 },
  text: { fontSize: 15, lineHeight: 22 },
  pill: {
    alignSelf: 'center',
    maxWidth: '90%',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  note: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
})
