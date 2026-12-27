import { router } from 'expo-router'

import fingerprint from '../../assets/onboarding/fingerprint.webp'
import { useAccount } from '../account/AccountProvider'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'
import { Scene } from '../ui/Scene'
import { useTask } from '../useTask'

export default function Create() {
  const { createAccount } = useAccount()
  const { busy, problem, run } = useTask()

  return (
    <Scene
      picture={fingerprint}
      light="you are"
      bold="the key."
      body="Your face or fingerprint opens Intent. Lose every device with your key and nobody can get your money back."
    >
      <Notice problem={problem} />
      <Button
        kind="light"
        label={problem === undefined ? 'Continue' : 'Try again'}
        busy={busy}
        onPress={() => run(createAccount)}
      />
      <Button kind="ghost" label="Back" disabled={busy} onPress={() => router.back()} />
    </Scene>
  )
}
