import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { AppState, Pressable, Share } from 'react-native'

import { useAccount } from '../../account/AccountProvider'
import { isFunded, needsRecovery, shouldAskRecovery } from '../../account/flow'
import { money } from '../../backend'
import { loadActivity, type ActivityItem } from '../../money/activity'
import { dollars } from '../../money/amount'
import { shortAddress } from '../../money/recipient'
import { useTheme } from '../../theme'
import { Actions } from '../../ui/Actions'
import { ActivityList } from '../../ui/ActivityList'
import { Button } from '../../ui/Button'
import { Notice } from '../../ui/Notice'
import { Screen } from '../../ui/Screen'
import { Body, Text } from '../../ui/Text'
import { useTask } from '../../useTask'

const RECENT = 3

export default function Home() {
  const theme = useTheme()
  const { session, refreshAccount, signOut } = useAccount()
  const { busy, problem, run } = useTask()
  const [recent, setRecent] = useState<ActivityItem[]>()

  const focused = useRef(false)

  const refresh = useCallback(
    () =>
      run(async () => {
        const next = await refreshAccount()
        if (focused.current && shouldAskRecovery(next, Date.now())) router.push('/recovery')
        setRecent((await loadActivity(money, next.address)).slice(0, RECENT))
      }),
    [run, refreshAccount]
  )

  // A deposit can land while the app is in the background.
  useFocusEffect(
    useCallback(() => {
      focused.current = true
      refresh()
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh()
      })
      return () => {
        focused.current = false
        listener.remove()
      }
    }, [refresh])
  )

  const balance = session?.balanceUsd
  const address = session?.address
  return (
    <Screen
      tab
      footer={
        <>
          <Notice problem={problem} />
          {problem === undefined ? null : (
            <Button label="Try again" busy={busy} onPress={refresh} />
          )}
          {session !== undefined && needsRecovery(session) ? (
            <Button
              kind="secondary"
              label="Add a recovery device"
              onPress={() => router.push('/recovery')}
            />
          ) : null}
          <Button kind="secondary" label="Sign out" onPress={() => void signOut()} />
        </>
      }
    >
      <Text color={theme.muted} weight={500} style={{ fontSize: 15 }}>
        Your balance
      </Text>
      <Text weight={700} style={{ fontSize: 56, lineHeight: 64, letterSpacing: -2 }}>
        {balance === undefined ? '–' : dollars(balance)}
      </Text>
      <Body>
        {balance !== undefined && !isFunded(balance)
          ? 'Your account is ready. It cost nothing to open.'
          : 'Held in dollars, and only you can open it.'}
      </Body>
      {address === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share your address"
          hitSlop={8}
          onPress={() => void Share.share({ message: address })}
        >
          <Text weight={500} color={theme.icon} style={{ fontSize: 15 }}>
            Share your address, {shortAddress(address)}
          </Text>
        </Pressable>
      )}
      <Actions pressable />
      {recent === undefined ? null : (
        <>
          <Text weight={600} style={{ fontSize: 17, marginTop: 16 }}>
            Recent activity
          </Text>
          {recent.length === 0 ? (
            <Body>Nothing yet. Your swaps and off-ramps will show here.</Body>
          ) : (
            <ActivityList items={recent} />
          )}
        </>
      )}
    </Screen>
  )
}
