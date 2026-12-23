import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef } from 'react'
import { AppState } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { isFunded, needsRecovery, shouldAskRecovery } from '../account/flow'
import { useTheme } from '../theme'
import { Actions } from '../ui/Actions'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'
import { Screen } from '../ui/Screen'
import { Body, Text } from '../ui/Text'
import { useTask } from '../useTask'

/** `1234.5` as `$1,234.50`, cut to the cent so it never shows more than there is. */
function dollars(balance: string): string {
  const [whole = '0', cents = ''] = balance.split('.')
  return `$${whole.replace(/\B(?=(\d{3})+$)/g, ',')}.${cents.slice(0, 2).padEnd(2, '0')}`
}

export default function Home() {
  const theme = useTheme()
  const { session, refreshAccount, signOut } = useAccount()
  const { busy, problem, run } = useTask()

  const focused = useRef(false)

  const refresh = useCallback(
    () =>
      run(async () => {
        const next = await refreshAccount()
        if (focused.current && shouldAskRecovery(next, Date.now())) router.push('/recovery')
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
  return (
    <Screen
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
          ? 'Your account is ready. It costs nothing to open or keep.'
          : 'Held in dollars, and only you can open it.'}
      </Body>
      <Actions />
    </Screen>
  )
}
