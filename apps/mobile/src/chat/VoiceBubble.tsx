import { useEffect, useState } from 'react'
import { ActivityIndicator, Animated, Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'
import { Text } from '../ui/Text'

import { Bubble } from './Bubble'
import { Waveform } from './Waveform'
import { clock, squeeze } from './heard'
import type { VoiceNote } from './transcribe'

const BARS = 32

/** A voice message on its way to becoming text, which then takes its place. */
export function VoiceBubble({
  note,
  problem,
  onRetry,
}: {
  note: VoiceNote
  problem: string | undefined
  onRetry: () => void
}) {
  const theme = useTheme()
  const ink = theme.onBubbleMe
  const [shown] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const animation = Animated.timing(shown, { toValue: 1, duration: 180, useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [shown])
  return (
    <Animated.View style={{ opacity: shown }}>
      <Bubble mine>
        <View style={styles.row}>
          {problem === undefined ? <ActivityIndicator size="small" color={ink} /> : null}
          <Waveform levels={squeeze(note.levels, BARS)} color={ink} />
          <Text weight={500} color={ink} style={styles.time}>
            {clock(note.seconds)}
          </Text>
        </View>
        {problem === undefined ? null : (
          <View accessibilityLiveRegion="polite">
            <Text color={ink} style={styles.problem}>
              {problem}
            </Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={onRetry}
              style={({ pressed }) => [styles.retry, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text weight={600} color={ink} style={styles.problem}>
                Try again
              </Text>
            </Pressable>
          </View>
        )}
      </Bubble>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  time: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  problem: { fontSize: 14, lineHeight: 20 },
  retry: { minHeight: 36, justifyContent: 'center' },
})
