import { router } from 'expo-router'

import { useAccount } from '../account/AccountProvider'
import { Story } from '../onboarding/Story'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Link } from '../ui/Link'
import { Notice } from '../ui/Notice'
import { Screen } from '../ui/Screen'
import { Body, Headline, Text } from '../ui/Text'
import { useFlag } from '../useFlag'
import { useTask } from '../useTask'

export default function Welcome() {
  const theme = useTheme()
  const { signIn } = useAccount()
  const { busy, problem, run } = useTask()
  const [introduced, setIntroduced] = useFlag('introduced')

  if (introduced === undefined) return null
  if (!introduced) {
    return (
      <Story
        onDone={(how) => {
          setIntroduced(true)
          if (how === 'finished') router.push('/demo')
        }}
      />
    )
  }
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
            Mobile beta, built on Stellar.
          </Text>
        </>
      }
    >
      <Headline light="a new intelligence" bold="for your money." />
      <Body>Say what you need. See exactly what will happen. Then you approve it.</Body>
      <Link label="Try it with a sample account" onPress={() => router.push('/demo')} />
      <Link label="Watch the introduction again" onPress={() => setIntroduced(false)} />
    </Screen>
  )
}
