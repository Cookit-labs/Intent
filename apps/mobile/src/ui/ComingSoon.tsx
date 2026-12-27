import { router } from 'expo-router'

import { Button } from './Button'
import { Screen } from './Screen'
import { Body, Headline } from './Text'

export function ComingSoon({ light, body }: { light: string; body: string }) {
  return (
    <Screen
      back
      footer={
        <Button kind="secondary" label="Back to home" onPress={() => router.dismissTo('/home')} />
      }
    >
      <Headline light={light} bold="coming soon." />
      <Body>{body}</Body>
    </Screen>
  )
}
