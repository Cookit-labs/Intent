import { router } from 'expo-router'
import { useState } from 'react'

import key from '../../assets/onboarding/key.webp'
import { useAccount } from '../account/AccountProvider'
import { isEmail } from '../account/recovery'
import { CLOUD } from '../cloud'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { EmailedCode } from '../ui/EmailedCode'
import { Field } from '../ui/Field'
import { Notice } from '../ui/Notice'
import { Scene } from '../ui/Scene'
import { Stage } from '../ui/Stage'
import { StageTitle } from '../ui/StageTitle'
import { Text } from '../ui/Text'
import { useTask } from '../useTask'

export default function RecoveryEmail() {
  const theme = useTheme()
  const { sendRecoveryCode, addRecoveryEmail } = useAccount()
  const { busy, problem, run, clear } = useTask()
  const [email, setEmail] = useState('')
  const [codeId, setCodeId] = useState<string>()
  const [added, setAdded] = useState(false)
  const address = email.trim()
  const send = async () => setCodeId(await sendRecoveryCode(address))

  if (added) {
    return (
      <Scene
        picture={key}
        light="you have a way"
        bold="back in."
        body={`If you lose this phone, tap "Lost your phone?" on a new one. You'll need your passkey and a code sent to ${address}. It takes 48 hours, so you have time to stop anyone else.`}
      >
        <Button kind="light" label="Done" onPress={() => router.dismissTo('/home')} />
      </Scene>
    )
  }
  if (codeId !== undefined) {
    return (
      <Stage
        title="Recovery email"
        top={
          <StageTitle light="check your" bold="email." body={`We sent six digits to ${address}.`} />
        }
        onBack={() => setCodeId(undefined)}
      >
        <EmailedCode
          label="Add this email"
          onCode={async (code) => {
            await addRecoveryEmail({ codeId, code })
            setAdded(true)
          }}
          onAgain={send}
        />
      </Stage>
    )
  }
  return (
    <Stage
      title="Recovery email"
      top={
        <StageTitle
          light="where can we"
          bold="reach you?"
          body="We'll only use it to get you back in. It can't pay or move your money."
        />
      }
    >
      <Field
        label="Email"
        value={email}
        onChangeText={(text) => {
          setEmail(text)
          clear()
        }}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        editable={!busy}
        note={`Pick one that isn't your ${CLOUD} account's. Then one stolen password can't open both.`}
      />
      <Notice problem={problem} />
      <Button
        label={problem === undefined ? 'Send me a code' : 'Try again'}
        busy={busy}
        disabled={!isEmail(email)}
        onPress={() => run(send)}
      />
      <Text color={theme.muted} style={{ fontSize: 13, lineHeight: 19 }}>
        A company called Turnkey keeps this key for you. Only a code sent to your email can use it,
        so Intent can&apos;t.
      </Text>
    </Stage>
  )
}
