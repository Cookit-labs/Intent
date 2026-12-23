import { useState } from 'react'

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
}

/** The one button that moves money. Pressing it asks for the passkey. */
export function Approve({ spend, raceId, disabled = false, onDone, onEdit }: Props) {
  const [pay] = useState(() => newSpend(spend, raceId))
  const { busy, problem, run } = useTask()
  const unsure = problem?.kind === 'unsure'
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
