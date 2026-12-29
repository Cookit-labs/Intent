import { useNavigation, usePreventRemove } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert } from 'react-native'

import { newSpend } from '../backend'
import type { Spend } from '../money/api'
import type { Receipt } from '../money/spend'
import type { SendSounds } from '../useSendSounds'
import { useTask } from '../useTask'

import { Button } from './Button'
import { Notice } from './Notice'
import { SwipeToSend, type SwipePhase } from './SwipeToSend'

/** Long enough to see the money leave, however fast the network answers. */
const SENDING_MS = 1400
const SENT_MS = 700
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

interface Props {
  /** Fixed for as long as this is on screen: give it a new `key` for a different payment. */
  spend: Spend
  raceId?: string | undefined
  disabled?: boolean
  onDone: (receipt: Receipt) => void
  /** Goes back to change it. Leave out when it can be changed on the same screen. */
  onEdit?: () => void
  /** The payment was sent and nobody knows yet whether it went through. */
  onUnsure?: () => void
  /** Whether leaving now could lose track of a payment. */
  onHold?: (held: boolean) => void
  sounds: SendSounds
  /** Swipe instead of press. `label` is the amount, such as "50 USDC", and `coin` its code. */
  swipe?: { label: string; coin: string; verb?: 'send' | 'get' }
}

/** The one button that moves money. Pressing or swiping it asks for the passkey. */
export function Approve({
  spend,
  raceId,
  disabled = false,
  onDone,
  onEdit,
  onUnsure,
  onHold,
  sounds,
  swipe,
}: Props) {
  const [pay] = useState(() => newSpend(spend, raceId))
  const { busy, problem, run } = useTask()
  const [phase, setPhase] = useState<SwipePhase>('idle')
  const unsure = problem?.kind === 'unsure'
  const held = busy || unsure
  const navigation = useNavigation()
  useEffect(() => {
    if (unsure) onUnsure?.()
  }, [unsure, onUnsure])
  useEffect(() => onHold?.(held), [held, onHold])
  // Leaving forgets the signed payment, and paying again from the form could then pay twice.
  usePreventRemove(held, ({ data }) => {
    if (busy) return
    Alert.alert(
      'This may have gone through',
      'Try again to check. If you leave now, look at your balance before you pay again.',
      [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
      ]
    )
  })

  async function send() {
    if (swipe === undefined) {
      onDone(await pay(sounds.sending))
      return
    }
    let left = 0
    let receipt: Receipt
    setPhase('asked')
    try {
      receipt = await pay(() => {
        left = Date.now()
        setPhase('sending')
        sounds.sending()
      })
    } catch (e) {
      setPhase('idle')
      throw e
    }
    await wait(left + SENDING_MS - Date.now())
    setPhase('sent')
    await wait(SENT_MS)
    onDone(receipt)
  }

  return (
    <>
      <Notice problem={problem} />
      {swipe === undefined || unsure ? (
        <Button
          label={problem === undefined ? 'Approve with passkey' : 'Try again'}
          busy={busy}
          // Checking on a payment already sent is always allowed.
          disabled={disabled && !unsure}
          onPress={() => run(send)}
        />
      ) : (
        <SwipeToSend
          label={swipe.label}
          coin={swipe.coin}
          {...(swipe.verb === undefined ? {} : { verb: swipe.verb })}
          phase={phase}
          disabled={disabled}
          onLand={sounds.land}
          onSwipe={() => run(send)}
        />
      )}
      {/* While a payment may have gone through, starting another could pay twice. */}
      {unsure || onEdit === undefined ? null : (
        <Button kind="secondary" label="Change something" disabled={busy} onPress={onEdit} />
      )}
    </>
  )
}
