import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator } from 'react-native'

import { useAccount } from '../../account/AccountProvider'
import { money } from '../../backend'
import { loadActivity, type ActivityItem } from '../../money/activity'
import { useTheme } from '../../theme'
import { ActivityList } from '../../ui/ActivityList'
import { Button } from '../../ui/Button'
import { Notice } from '../../ui/Notice'
import { Screen } from '../../ui/Screen'
import { Body, Headline } from '../../ui/Text'
import { useTask } from '../../useTask'

export default function Activity() {
  const theme = useTheme()
  const { session, refreshAccount } = useAccount()
  const { busy, problem, run } = useTask()
  const [items, setItems] = useState<ActivityItem[]>()
  const known = session?.address

  const load = useCallback(
    () =>
      run(async () => {
        const address = known ?? (await refreshAccount()).address
        setItems(await loadActivity(money, address))
      }),
    [run, refreshAccount, known]
  )
  useFocusEffect(load)

  return (
    <Screen
      tab
      footer={
        problem === undefined ? undefined : (
          <>
            <Notice problem={problem} />
            <Button label="Try again" busy={busy} onPress={load} />
          </>
        )
      }
    >
      <Headline light="everything you've" bold="done." />
      {items === undefined ? (
        busy ? (
          <ActivityIndicator color={theme.icon} style={{ marginTop: 24 }} />
        ) : null
      ) : items.length === 0 ? (
        <Body>Nothing yet. Money you get, send, swap or off-ramp will show here.</Body>
      ) : (
        <ActivityList items={items} />
      )}
    </Screen>
  )
}
