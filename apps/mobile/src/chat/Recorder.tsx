import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio'
import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'
import { Icon, ICONS } from '../ui/Icon'
import { Text } from '../ui/Text'

import { BAR_STEP, Waveform } from './Waveform'
import { clock, isSilent, loudness } from './heard'
import { discard, type VoiceNote } from './transcribe'

const TICK_MS = 80
const MAX_SECONDS = 60
/** Anything shorter was a slip of the finger. */
const MIN_SECONDS = 0.6

const NOT_ALLOWED = "Allow the microphone in your phone's settings to talk to Intent."
const BROKEN = "Voice isn't working right now. You can type instead."
const SILENT = "I didn't hear anything. Tap the mic to try again."
const TOO_SHORT = 'That was too short. Tap the mic and speak, then send.'

const OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
  numberOfChannels: 1,
  bitRate: 64_000,
}

/** Records on an iPhone, then puts sound back to what the payment sounds expect. */
const micOn = () => setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
const micOff = () =>
  setAudioModeAsync({
    allowsRecording: false,
    playsInSilentMode: false,
    interruptionMode: 'mixWithOthers',
  }).catch(() => undefined)

interface Props {
  onSend: (note: VoiceNote) => void
  /** Closed without a message, with why when it wasn't the person's choice. */
  onClose: (problem?: string) => void
}

/** Takes the message box's place while it listens. It starts at once and stops when it goes away. */
export function Recorder({ onSend, onClose }: Props) {
  const theme = useTheme()
  const recorder = useAudioRecorder(OPTIONS)
  const [levels, setLevels] = useState<number[]>([])
  const [seconds, setSeconds] = useState(0)
  const [width, setWidth] = useState(0)
  const [on, setOn] = useState(false)
  const heard = useRef<number[]>([])
  const ended = useRef(false)
  const answer = useRef({ onSend, onClose })
  useEffect(() => {
    answer.current = { onSend, onClose }
  })

  const end = useCallback(
    async (send: boolean) => {
      if (ended.current) return
      ended.current = true
      const length = recorder.getStatus().durationMillis / 1000
      try {
        await recorder.stop()
      } catch {
        await micOff()
        answer.current.onClose(send ? BROKEN : undefined)
        return
      }
      await micOff()
      const { uri } = recorder
      const silent = isSilent(heard.current)
      // Speech models make words up over silence, so a silent recording never leaves the phone.
      if (send && uri !== null && length >= MIN_SECONDS && !silent) {
        answer.current.onSend({ uri, seconds: length, levels: heard.current })
        return
      }
      if (uri !== null) discard(uri)
      answer.current.onClose(!send ? undefined : length < MIN_SECONDS ? TOO_SHORT : SILENT)
    },
    [recorder]
  )

  useEffect(() => {
    let gone = false
    const start = async () => {
      const { granted } = await requestRecordingPermissionsAsync()
      if (gone || ended.current) return
      if (!granted) {
        ended.current = true
        answer.current.onClose(NOT_ALLOWED)
        return
      }
      await micOn()
      await recorder.prepareToRecordAsync()
      // They may have left while the phone was getting ready.
      if (gone || ended.current) {
        await micOff()
        return
      }
      recorder.record()
      impactAsync(ImpactFeedbackStyle.Light).catch(() => undefined)
      setOn(true)
    }
    start().catch(() => {
      if (gone || ended.current) return
      ended.current = true
      void micOff()
      answer.current.onClose(BROKEN)
    })
    return () => {
      gone = true
      if (!ended.current) {
        ended.current = true
        // The recorder itself is let go of with this screen, which stops it.
        void micOff()
      }
    }
  }, [recorder])

  useEffect(() => {
    if (!on) return
    const timer = setInterval(() => {
      if (ended.current) return
      const { metering, durationMillis } = recorder.getStatus()
      heard.current.push(loudness(metering))
      setLevels([...heard.current])
      setSeconds(durationMillis / 1000)
      if (durationMillis >= MAX_SECONDS * 1000) void end(true)
    }, TICK_MS)
    // The mic must never stay on out of sight.
    const away = AppState.addEventListener('change', (state) => {
      if (state === 'background') void end(false)
    })
    return () => {
      clearInterval(timer)
      away.remove()
    }
  }, [on, recorder, end])

  const room = Math.max(0, Math.floor(width / BAR_STEP))
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Delete this recording"
        onPress={() => void end(false)}
        style={({ pressed }) => [styles.round, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Icon d={ICONS.trash} color={theme.muted} />
      </Pressable>
      <View
        accessible
        accessibilityLabel="Recording your message"
        style={[styles.strip, { backgroundColor: theme.surface }]}
      >
        <Text weight={500} maxFontSizeMultiplier={1.2} style={styles.time}>
          {clock(seconds)}
        </Text>
        <View
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          style={styles.wave}
        >
          <Waveform levels={room === 0 ? [] : levels.slice(-room)} color={theme.icon} />
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send voice message"
        accessibilityState={{ disabled: !on }}
        disabled={!on}
        onPress={() => void end(true)}
        style={({ pressed }) => [
          styles.round,
          { backgroundColor: theme.accent, opacity: pressed || !on ? 0.6 : 1 },
        ]}
      >
        <Icon d={ICONS.next} color={theme.onAccent} />
      </Pressable>
    </>
  )
}

const styles = StyleSheet.create({
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strip: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
  },
  time: { fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] },
  wave: { flex: 1, overflow: 'hidden' },
})
