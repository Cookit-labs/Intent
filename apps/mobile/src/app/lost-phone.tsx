import { router } from 'expo-router'
import { useState } from 'react'

import key from '../../assets/onboarding/key.webp'
import { useAccount } from '../account/AccountProvider'
import type { RecoveryKey } from '../account/types'
import { CLOUD } from '../cloud'
import { Button } from '../ui/Button'
import { EmailedCode } from '../ui/EmailedCode'
import { Notice } from '../ui/Notice'
import { Scene } from '../ui/Scene'
import { Stage } from '../ui/Stage'
import { StageTitle } from '../ui/StageTitle'
import { useTask } from '../useTask'

/** On a new phone: the passkey finds the account, and a recovery key asks to move it here. */
export default function LostPhone() {
  const { findAccount, refreshAccount, sendRecoveryCode, startRecovery } = useAccount()
  const { busy, problem, run } = useTask()
  const [keys, setKeys] = useState<RecoveryKey[]>()
  const [codeId, setCodeId] = useState<string>()
  const email = keys?.find(({ kind }) => kind === 'email')
  const deviceId = keys?.find(({ kind }) => kind === 'device')?.id
  const send = async () => setCodeId(await sendRecoveryCode())

  async function find() {
    const { recoveryKeys = [], recovery } = await findAccount()
    // With one key there is nothing to replace, and a wait that has started needs no second start.
    // Reading the account again signs this phone in, and that opens Home.
    if (recoveryKeys.length === 0 || recovery) await refreshAccount()
    else setKeys(recoveryKeys)
  }

  if (codeId !== undefined && email !== undefined) {
    return (
      <Stage
        title="Lost your phone?"
        top={
          <StageTitle
            light="check your"
            bold="email."
            body={`We sent six digits to ${email.label}.`}
          />
        }
        onBack={() => setCodeId(undefined)}
      >
        <EmailedCode
          label="Move to this phone"
          onCode={(code) => startRecovery({ codeId, code })}
          onAgain={send}
        />
      </Stage>
    )
  }
  if (keys !== undefined) {
    return (
      <Scene
        picture={key}
        light="we found"
        bold="your account."
        body="Now prove it's you a second way. Your new phone can look right away, and pay after 48 hours."
      >
        <Notice problem={problem} />
        {email === undefined ? null : (
          <Button
            kind="light"
            label={`Email a code to ${email.label}`}
            busy={busy}
            onPress={() => run(send)}
          />
        )}
        {deviceId === undefined ? null : (
          <Button
            kind={email === undefined ? 'light' : 'ghost'}
            label="Use my other device"
            busy={busy}
            onPress={() => run(() => startRecovery({ deviceId }))}
          />
        )}
        <Button kind="ghost" label="Back" disabled={busy} onPress={() => setKeys(undefined)} />
      </Scene>
    )
  }
  return (
    <Scene
      picture={key}
      light="lost your"
      bold="phone?"
      body={`Your passkey is still in your ${CLOUD} account. Sign in to that account on this phone first, then use your passkey to find your money.`}
    >
      <Notice problem={problem} />
      <Button
        kind="light"
        label={problem === undefined ? 'Find my account' : 'Try again'}
        busy={busy}
        onPress={() => run(find)}
      />
      <Button kind="ghost" label="Back" disabled={busy} onPress={() => router.back()} />
    </Scene>
  )
}
