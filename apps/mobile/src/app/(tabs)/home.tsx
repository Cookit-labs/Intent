import { router, useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet } from 'react-native'

import { useAccount } from '../../account/AccountProvider'
import { shouldAskRecovery } from '../../account/flow'
import { homeState, type HomeState } from '../../account/home-state'
import { money, NETWORK_NAME } from '../../backend'
import { loadActivity, type ActivityItem } from '../../money/activity'
import { useTheme } from '../../theme'
import { Actions } from '../../ui/Actions'
import { ActivityList } from '../../ui/ActivityList'
import { Balance } from '../../ui/Balance'
import { Button } from '../../ui/Button'
import { Guide } from '../../ui/Guide'
import { Icon, ICONS } from '../../ui/Icon'
import { Link } from '../../ui/Link'
import { Screen } from '../../ui/Screen'
import { Body, Text } from '../../ui/Text'
import { useTask } from '../../useTask'

const RECENT = 3
const HELP_URL = 'https://app.runintent.xyz'

const NOTE: Record<HomeState, string> = {
  unknown: 'Reading your balance.',
  empty: 'Your account is open and holds nothing yet.',
  unprotected: 'Held in digital dollars. No recovery device yet.',
  active: 'Held in digital dollars. Only you can open it.',
}

export default function Home() {
  const theme = useTheme()
  const { session, refreshAccount, signOut } = useAccount()
  const account = useTask()
  const history = useTask()
  const [recent, setRecent] = useState<ActivityItem[]>()

  const focused = useRef(false)

  const { run: runAccount } = account
  const { run: runHistory } = history
  const refresh = useCallback(
    () =>
      runAccount(async () => {
        const next = await refreshAccount()
        if (focused.current && shouldAskRecovery(next, Date.now())) router.push('/recovery')
        // Apart from the balance, so one failing doesn't hide the other.
        runHistory(async () => {
          setRecent((await loadActivity(money, next.address)).slice(0, RECENT))
        })
      }),
    [runAccount, runHistory, refreshAccount]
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

  const state = homeState(session)
  const balance = session?.balanceUsd
  const stale = account.problem !== undefined
  const failed = account.problem ?? history.problem
  return (
    <Screen
      tab
      footer={<Button kind="secondary" label="Sign out" onPress={() => void signOut()} />}
    >
      <Balance
        amount={balance}
        note={
          !stale
            ? NOTE[state]
            : balance === undefined
              ? "We couldn't read your balance."
              : 'This is the last balance we read. It may have changed.'
        }
      />

      {account.problem === undefined ? null : (
        <>
          <Guide
            warn
            title="Your balance isn't up to date"
            body={account.problem.message}
            label="Try again"
            busy={account.busy}
            onPress={refresh}
          />
          <Link label="Get help on the web app" onPress={() => void Linking.openURL(HELP_URL)} />
        </>
      )}

      {state === 'empty' && !stale ? (
        <Guide
          title="Add your first dollars"
          body={`Your account holds USDC on ${NETWORK_NAME}. See your address, and what to know before you send anything to it.`}
          label="Add money"
          onPress={() => router.push('/receive')}
        />
      ) : null}
      {state === 'unprotected' ? (
        <Guide
          warn
          title="Add a second way in"
          body="If you lose every device with your key, nobody can get your money back. A recovery device is a spare."
          label="Add a recovery device"
          onPress={() => router.push('/recovery')}
        />
      ) : null}

      <Prompt />
      {state === 'empty' ? null : <Actions />}

      {balance === undefined || state === 'empty' ? null : (
        <Text color={theme.muted} style={styles.aside}>
          {`On ${NETWORK_NAME}. Home shows your USDC only; other tokens you hold aren't counted here yet.`}
        </Text>
      )}

      <Text accessibilityRole="header" weight={600} style={styles.heading}>
        Recent activity
      </Text>
      {recent === undefined ? (
        failed === undefined ? (
          <ActivityIndicator color={theme.icon} style={{ alignSelf: 'flex-start' }} />
        ) : (
          <>
            <Body>{"We couldn't load your activity."}</Body>
            {stale ? null : <Link label="Try again" onPress={refresh} />}
          </>
        )
      ) : recent.length === 0 ? (
        <Body>Nothing yet. Your swaps and off-ramps will show here.</Body>
      ) : (
        <>
          {failed === undefined ? null : (
            <Text color={theme.muted} style={styles.aside}>
              {"We couldn't refresh this list, so it may be out of date."}
            </Text>
          )}
          <ActivityList items={recent} />
          <Link label="See all activity" onPress={() => router.push('/activity')} />
        </>
      )}
    </Screen>
  )
}

/** The way into the chat, shaped like the box that opens there. */
function Prompt() {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="What would you like to do? Opens the chat"
      onPress={() => router.push('/chat')}
      style={({ pressed }) => [
        styles.prompt,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <Text style={styles.promptText}>What would you like to do?</Text>
      <Icon d={ICONS.chat} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  prompt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 60,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  promptText: { fontSize: 17, lineHeight: 24, flexShrink: 1 },
  aside: { fontSize: 13, lineHeight: 19 },
  heading: { fontSize: 17, marginTop: 12 },
})
