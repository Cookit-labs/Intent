import { router } from 'expo-router'

import { Button } from './Button'
import { Details } from './Details'
import { Screen } from './Screen'
import { Body, Headline } from './Text'

interface Props {
  light: string
  bold: string
  body: string
  rows: { label: string; value: string }[]
}

export function Done({ light, bold, body, rows }: Props) {
  return (
    <Screen back footer={<Button label="Done" onPress={() => router.dismissTo('/home')} />}>
      <Headline light={light} bold={bold} />
      <Body>{body}</Body>
      <Details rows={rows} />
    </Screen>
  )
}
