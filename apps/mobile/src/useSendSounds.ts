import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from 'expo-audio'
import {
  impactAsync,
  ImpactFeedbackStyle,
  notificationAsync,
  NotificationFeedbackType,
} from 'expo-haptics'
import { useEffect, useRef, useState } from 'react'

import land from '../assets/sounds/land.m4a'
import send from '../assets/sounds/send.m4a'
import sent from '../assets/sounds/sent.m4a'

import { useFlag } from './useFlag'

export interface SendSounds {
  land: () => void
  sending: () => void
  sent: () => void
}

/** A sound or a buzz that doesn't work must never get in the way of a payment. */
function quietly(play: () => Promise<unknown>) {
  try {
    play().catch(() => undefined)
  } catch {
    // Nothing to hear, nothing lost.
  }
}

/**
 * What sending money sounds and feels like. Call it on the screen that outlives the slide, so a
 * sound isn't cut off when the slide goes away. The Sounds switch leaves the vibration on.
 */
export function useSendSounds(): SendSounds {
  const [off] = useFlag('sounds-off')
  const muted = useRef(off)
  const landing = useAudioPlayer(land)
  const flying = useAudioPlayer(send)
  const bell = useAudioPlayer(sent)
  const players = useRef({ landing, flying, bell })

  useEffect(() => {
    muted.current = off
    players.current = { landing, flying, bell }
  }, [off, landing, flying, bell])

  useEffect(() => {
    quietly(() =>
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' })
    )
  }, [])

  const [sounds] = useState<SendSounds>(() => {
    const play = (player: () => AudioPlayer) =>
      quietly(async () => {
        if (muted.current === true) return
        await player().seekTo(0)
        player().play()
      })
    return {
      land() {
        quietly(() => impactAsync(ImpactFeedbackStyle.Medium))
        play(() => players.current.landing)
      },
      // Once, not on repeat: a payment that fails must not go on sounding like one on its way.
      sending: () => play(() => players.current.flying),
      sent() {
        quietly(() => notificationAsync(NotificationFeedbackType.Success))
        play(() => players.current.bell)
      },
    }
  })
  return sounds
}
