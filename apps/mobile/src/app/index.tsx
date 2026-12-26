import type { ChainSlug } from '@intent/types'
import { router } from 'expo-router'

import { useAccount } from '../account/AccountProvider'
import { useTheme } from '../theme'
import { Actions } from '../ui/Actions'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'
import { Screen } from '../ui/Screen'
import { Body, Headline, Text } from '../ui/Text'
import { useTask } from '../useTask'

const CHAIN: ChainSlug = 'stellar'

export default function Welcome() {
  const theme = useTheme()
  const { signIn } = useAccount()
  const { busy, problem, run } = useTask()

  return (
    <Screen
      footer={
        <>
          <Notice problem={problem} />
          <Button
            label="Create your account"
            disabled={busy}
            onPress={() => router.push('/create')}
          />
          <Button
            kind="secondary"
            label={problem === undefined ? 'I already have one' : 'Try signing in again'}
            busy={busy}
            onPress={() => run(signIn)}
          />
          <Text color={theme.muted} style={{ fontSize: 13, textAlign: 'center', marginTop: 4 }}>
            Mobile beta, built on {CHAIN === 'stellar' ? 'Stellar' : CHAIN}.
          </Text>
        </>
      }
    >
      <Headline light="a neobank you can" bold="talk to." />
      <Body>
        Hold dollars, pay your bills and send naira to anyone. Just tell Intent what you need.
      </Body>
      <Actions />
    </Screen>
  )
}
