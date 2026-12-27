import { useNavigation, usePreventRemove } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert } from 'react-native'

import { newSpend } from '../backend'
import type { Spend } from '../money/api'
import { useTask } from '../useTask'

import { Button } from './Button'
import { Notice } from './Notice'

interface Props {
  /** Fixed for as long as this is on screen: give it a new `key` for a different payment. */
  spend: Spend
  raceId?: string | undefined
  disabled?: boolean
  onDone: () => void
  onEdit: () => void
  /** The payment was sent and nobody knows yet whether it went through. */
  onUnsure?: () => void
}

/** The one button that moves money. Pressing it asks for the passkey. */
export function Approve({ spend, raceId, disabled = false, onDone, onEdit, onUnsure }: Props) {
  const [pay] = useState(() => newSpend(spend, raceId))
  const { busy, problem, run } = useTask()
  const unsure = problem?.kind === 'unsure'
  const navigation = useNavigation()
  useEffect(() => {
    if (unsure) onUnsure?.()
  }, [unsure, onUnsure])
  // Leaving forgets the signed payment, and paying again from the form could then pay twice.
  usePreventRemove(busy || unsure, ({ data }) => {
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
  return (
    <>
      <Notice problem={problem} />
      <Button
        label={problem === undefined ? 'Approve with passkey' : 'Try again'}
        busy={busy}
        // Checking on a payment already sent is always allowed.
        disabled={disabled && !unsure}
        onPress={() =>
          run(async () => {
            await pay()
            onDone()
          })
        }
      />
      {/* While a payment may have gone through, starting another could pay twice. */}
      {unsure ? null : (
        <Button kind="secondary" label="Change something" disabled={busy} onPress={onEdit} />
      )}
    </>
  )
}
