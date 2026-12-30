import { router } from 'expo-router'
import type { ReactNode } from 'react'

import { Button } from './Button'
import { Details, type Detail } from './Details'
import { Screen } from './Screen'
import { Body, Headline } from './Text'

interface Props {
  light: string
  bold: string
  body: string
  rows: Detail[]
  /** Above the rows, such as how far along it is. */
  top?: ReactNode
  /** Under the rows. */
  children?: ReactNode
}

export function Done({ light, bold, body, rows, top, children }: Props) {
  return (
    <Screen back footer={<Button label="Done" onPress={() => router.dismissTo('/home')} />}>
      <Headline light={light} bold={bold} />
      <Body>{body}</Body>
      {top}
      <Details rows={rows} />
      {children}
    </Screen>
  )
}
