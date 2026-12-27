import { requireOptionalNativeModule } from 'expo'
import { startActivityAsync } from 'expo-intent-launcher'
import type { ExpoSpeechRecognitionModule } from 'expo-speech-recognition'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'

import { PREVIEW } from '../preview'

import { join, voiceProblem } from './heard'

// Importing the package itself throws in Expo Go, which doesn't have the native half.
const speech =
  requireOptionalNativeModule<typeof ExpoSpeechRecognitionModule>('ExpoSpeechRecognition')
/** Expo Go can still open Android's own speech screen, which gives the words back when it closes. */
const SYSTEM_SCREEN = speech === null && PREVIEW && Platform.OS === 'android'
const LANGUAGE = 'en-US'
const WORDS = ['Intent', 'USDC', 'XLM', 'off-ramp', 'naira']

async function askSystem(): Promise<string> {
  const { extra } = await startActivityAsync('android.speech.action.RECOGNIZE_SPEECH', {
    extra: {
      'android.speech.extra.LANGUAGE_MODEL': 'free_form',
      'android.speech.extra.LANGUAGE': LANGUAGE,
    },
  })
  const results = (extra as Record<string, unknown> | undefined)?.['android.speech.extra.RESULTS']
  const best: unknown = Array.isArray(results) ? results[0] : undefined
  return typeof best === 'string' ? best : ''
}

/** Turns speech into text in the message box. Nothing is sent until the person sends it. */
export function useVoice(onText: (text: string) => void) {
  const [available] = useState(() => SYSTEM_SCREEN || speech?.isRecognitionAvailable() === true)
  const [listening, setListening] = useState(false)
  const [problem, setProblem] = useState<string>()
  /** What was typed before this turn of listening. Undefined when late words must be dropped. */
  const typed = useRef<string | undefined>(undefined)
  const write = useRef(onText)
  useEffect(() => {
    write.current = onText
  })

  const cancel = useCallback(() => {
    if (typed.current === undefined) return
    typed.current = undefined
    setListening(false)
    speech?.abort()
  }, [])

  useEffect(() => {
    if (speech === null) return
    const end = () => {
      typed.current = undefined
      setListening(false)
    }
    const subscriptions = [
      speech.addListener('result', ({ results }) => {
        const said = results[0]?.transcript ?? ''
        if (typed.current !== undefined && said !== '') write.current(join(typed.current, said))
      }),
      speech.addListener('error', ({ error }) => {
        if (typed.current !== undefined) setProblem(voiceProblem(error))
        end()
      }),
      speech.addListener('end', end),
    ]
    return () => {
      cancel()
      subscriptions.forEach((subscription) => subscription.remove())
    }
  }, [cancel])

  async function start(draft: string) {
    typed.current = draft
    setProblem(undefined)
    setListening(true)
    try {
      if (speech === null) {
        const said = await askSystem()
        if (typed.current !== undefined && said !== '') write.current(join(draft, said))
        typed.current = undefined
        setListening(false)
        return
      }
      const { granted } = await speech.requestPermissionsAsync()
      // They may have left or started typing while the question was up.
      if (typed.current === undefined) return
      if (!granted) {
        typed.current = undefined
        setListening(false)
        setProblem(voiceProblem('not-allowed'))
        return
      }
      speech.start({
        lang: LANGUAGE,
        interimResults: true,
        addsPunctuation: false,
        contextualStrings: WORDS,
        iosTaskHint: 'dictation',
      })
    } catch {
      typed.current = undefined
      setListening(false)
      setProblem(voiceProblem('unknown'))
    }
  }

  return {
    available,
    listening,
    problem,
    cancel,
    /** Starts listening, or stops and keeps what was heard. */
    toggle: (draft: string) => (listening ? speech?.stop() : void start(draft)),
  }
}
