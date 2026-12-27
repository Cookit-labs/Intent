import { router } from 'expo-router'

import key from '../../assets/onboarding/key.webp'
import { useAccount } from '../account/AccountProvider'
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
      body="Add a second phone, a laptop or a hardware key. Lose every device with your key and nobody can get your money back."
    >
      <Notice problem={adding.problem ?? skipping.problem} />
      <Button
        kind="light"
        label={adding.problem === undefined ? 'Add a device' : 'Try again'}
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
