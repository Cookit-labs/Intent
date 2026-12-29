import { router } from 'expo-router'

import key from '../../assets/onboarding/key.webp'
import { useAccount } from '../account/AccountProvider'
import { CLOUD } from '../cloud'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'
import { Scene } from '../ui/Scene'
import { useTask } from '../useTask'

export default function Recovery() {
  const { addRecovery, remindLater } = useAccount()
  const adding = useTask()
  const skipping = useTask()
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/home'))

  return (
    <Scene
      picture={key}
      light="keep a way"
      bold="back in."
      body={`Lose this phone and your email or another device gets you back in. Lose both this phone and your ${CLOUD} account, and nobody can, not even Intent.`}
    >
      <Notice problem={adding.problem ?? skipping.problem} />
      <Button
        kind="light"
        label="Use an email"
        disabled={adding.busy || skipping.busy}
        onPress={() => router.replace('/recovery-email')}
      />
      <Button
        kind="ghost"
        label={adding.problem === undefined ? 'Use another device' : 'Try again'}
        busy={adding.busy}
        disabled={skipping.busy}
        onPress={() =>
          adding.run(async () => {
            await addRecovery()
            leave()
          })
        }
      />
      <Button
        kind="ghost"
        label="Not now"
        disabled={adding.busy}
        busy={skipping.busy}
        onPress={() =>
          skipping.run(async () => {
            await remindLater()
            leave()
          })
        }
      />
    </Scene>
  )
}
