import { router } from 'expo-router'
import { Pressable } from 'react-native'

import mark from '../../assets/onboarding/mark.webp'
import { useAccount } from '../account/AccountProvider'
import { Story } from '../onboarding/Story'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'
import { Scene } from '../ui/Scene'
import { Text } from '../ui/Text'
import { useFlag } from '../useFlag'
import { useTask } from '../useTask'

export default function Welcome() {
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
    <Scene
      picture={mark}
      light={'a new intelligence\n'}
      bold="for your money."
      corner={
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          onPress={() => setIntroduced(false)}
          style={{ alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' }}
        >
          <Text weight={500} color="#ffffff" style={{ fontSize: 15 }}>
            See how it works
          </Text>
        </Pressable>
      }
    >
      <Notice problem={problem} />
      <Button
        kind="light"
        label="Create your account"
        disabled={busy}
        onPress={() => router.push('/create')}
      />
      <Button
        kind="ghost"
        label={problem === undefined ? 'Sign in' : 'Try signing in again'}
        busy={busy}
        onPress={() => run(signIn)}
      />
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => router.push('/lost-phone')}
        style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}
      >
        <Text weight={500} color="#c3c4ca" style={{ fontSize: 15 }}>
          Lost your phone?
        </Text>
      </Pressable>
    </Scene>
  )
}
