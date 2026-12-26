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
  { d: ICONS.phone, text: 'A second phone, or the phone of someone you trust.' },
  { d: ICONS.laptop, text: 'A laptop, by scanning the code your phone shows.' },
  { d: ICONS.key, text: 'A hardware key you keep somewhere safe.' },
]

export default function Recovery() {
  const { addRecovery, remindLater } = useAccount()
  const adding = useTask()
  const skipping = useTask()
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/home'))

  return (
    <Screen
      footer={
        <>
          <Notice problem={adding.problem ?? skipping.problem} />
          <Button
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
            kind="secondary"
            label="Not now, remind me in a week"
            disabled={adding.busy}
            busy={skipping.busy}
            onPress={() =>
              skipping.run(async () => {
                await remindLater()
                leave()
              })
            }
          />
        </>
      }
    >
      <Headline light="keep a way" bold="back in." />
      <Body>
        Intent can&apos;t open your account for you. If you lose every device with your key, nobody
        can get your money back.
      </Body>
      <Points items={POINTS} />
    </Screen>
  )
}
