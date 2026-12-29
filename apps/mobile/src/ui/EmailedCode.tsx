import { useState } from 'react'

import { useTask } from '../useTask'

import { Button } from './Button'
import { Field } from './Field'
import { Notice } from './Notice'

const LENGTH = 6

/** Takes the six digits that were emailed. `onAgain` sends new ones. */
export function EmailedCode({
  label,
  onCode,
  onAgain,
}: {
  label: string
  onCode: (code: string) => Promise<unknown>
  onAgain: () => Promise<unknown>
}) {
  const [code, setCode] = useState('')
  const checking = useTask()
  const sending = useTask()
  return (
    <>
      <Field
        label="Code from the email"
        value={code}
        onChangeText={(text) => {
          setCode(text.replace(/\D/g, '').slice(0, LENGTH))
          checking.clear()
        }}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
        editable={!checking.busy}
      />
      <Notice problem={checking.problem ?? sending.problem} />
      <Button
        label={checking.problem === undefined ? label : 'Try again'}
        busy={checking.busy}
        disabled={code.length < LENGTH || sending.busy}
        onPress={() => checking.run(() => onCode(code))}
      />
      <Button
        kind="soft"
        label="Send a new code"
        busy={sending.busy}
        disabled={checking.busy}
        onPress={() =>
          sending.run(async () => {
            await onAgain()
            setCode('')
            checking.clear()
          })
        }
      />
    </>
  )
}
