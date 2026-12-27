import { router } from 'expo-router'

import { useAccount } from '../account/AccountProvider'
import { Button } from '../ui/Button'
import { ICONS } from '../ui/Icon'
import { Notice } from '../ui/Notice'
import { Points } from '../ui/Points'
import { Screen } from '../ui/Screen'
import { Body, Headline } from '../ui/Text'
import { useTask } from '../useTask'

const POINTS = [
  { d: ICONS.lock, text: 'No password to remember, and nothing to write down.' },
  {
    d: ICONS.cloud,
    text: 'Saved to your iCloud or Google account, so a new phone can open it too.',
  },
  { d: ICONS.face, text: 'Your phone asks twice: once to make your key, once to sign you in.' },
  {
    d: ICONS.key,
    text: "Intent can't replace your key. If you lose every device that has it, nobody can get your money back, so add a second device once you have money in.",
  },
]

export default function Create() {
  const { createAccount } = useAccount()
  const { busy, problem, run } = useTask()

  return (
    <Screen
      footer={
        <>
          <Notice problem={problem} />
          <Button
            label={problem === undefined ? 'Continue' : 'Try again'}
            busy={busy}
            onPress={() => run(createAccount)}
          />
          <Button kind="secondary" label="Back" disabled={busy} onPress={() => router.back()} />
        </>
      }
    >
      <Headline light="your face or fingerprint" bold="is your key." />
      <Body>Intent opens with the same thing that unlocks your phone. It takes a few seconds.</Body>
      <Points items={POINTS} />
    </Screen>
  )
}
