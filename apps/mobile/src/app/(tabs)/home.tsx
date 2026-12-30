import { router, useFocusEffect, useIsFocused } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useRef, useState } from 'react'
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAccount } from '../../account/AccountProvider'
import { shouldAskRecovery } from '../../account/flow'
import { homeState } from '../../account/home-state'
import { money } from '../../backend'
import { HeldCoins } from '../../home/HeldCoins'
import { Hero, OVERLAP } from '../../home/Hero'
import { Markets } from '../../home/Markets'
import { Protect, TakeOver } from '../../home/Protect'
import { SmallCoins } from '../../home/SmallCoins'
import { Stocks } from '../../home/Stocks'
import { useMarket } from '../../home/useMarket'
import { loadActivity, type ActivityItem } from '../../money/activity'
import { useTheme } from '../../theme'
import { ActivityList } from '../../ui/ActivityList'
import { Card } from '../../ui/Card'
import { Icon, ICONS } from '../../ui/Icon'
import { Section } from '../../ui/Section'
import { Text } from '../../ui/Text'
import { useFlag } from '../../useFlag'
import { useTask } from '../../useTask'

const RECENT = 3

export default function Home() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const onScreen = useIsFocused()
  const { session, refreshAccount } = useAccount()
  const account = useTask()
  const history = useTask()
  const { market, reload } = useMarket()
  const [recent, setRecent] = useState<ActivityItem[]>()
  const [heroHeight, setHeroHeight] = useState(0)
  const [past, setPast] = useState(false)
  const [pulled, setPulled] = useState(false)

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

  const [hidden] = useFlag('balance-hidden')
  const state = homeState(session)
  const failed = account.problem ?? history.problem
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      {onScreen ? <StatusBar style={past && !theme.dark ? 'dark' : 'light'} /> : null}
      <ScrollView
        // Naming the wallet opens a keyboard, and its button must take the first tap.
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) =>
          setPast(nativeEvent.contentOffset.y > heroHeight - OVERLAP - insets.top)
        }
        refreshControl={
          <RefreshControl
            refreshing={pulled && account.busy}
            progressViewOffset={insets.top}
            onRefresh={() => {
              setPulled(true)
              refresh()
            }}
          />
        }
      >
        <View onLayout={({ nativeEvent }) => setHeroHeight(nativeEvent.layout.height)}>
          <Hero
            amount={session?.balanceUsd}
            empty={state === 'empty'}
            onRetry={account.problem === undefined ? undefined : refresh}
          />
        </View>

        <View style={[styles.page, { backgroundColor: theme.background }]}>
          <Ask />
          {session?.recovery ? (
            <TakeOver recovery={session.recovery} />
          ) : state === 'unprotected' ? (
            <Protect />
          ) : null}
          {session?.coins === undefined || session.coins.length === 0 ? null : (
            <Section title="Your coins">
              <HeldCoins held={session.coins} hidden={hidden === true} />
            </Section>
          )}
          <SmallCoins hidden={hidden === true} />

          <Section title="Stocks">
            <Stocks market={market} reload={reload} />
          </Section>

          <Section title="Coin prices">
            <Markets market={market} reload={reload} />
          </Section>

          {recent !== undefined && recent.length > 0 ? (
            <Section title="Activity" onMore={() => router.push('/activity')}>
              <Card>
                <ActivityList items={recent} />
              </Card>
            </Section>
          ) : failed !== undefined ? (
            <Section title="Activity">
              <Text color={theme.muted} style={styles.quiet}>
                {failed.message}
              </Text>
            </Section>
          ) : null}
        </View>
      </ScrollView>
      {past ? (
        <View style={[styles.scrim, { height: insets.top, backgroundColor: theme.background }]} />
      ) : null}
    </View>
  )
}

/** The way into the chat, shaped like the box that opens there. */
function Ask() {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="What would you like to do? Opens the chat"
      onPress={() => router.push('/chat')}
      style={({ pressed }) => [
        styles.ask,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text color={theme.muted} style={styles.askText}>
        What would you like to do?
      </Text>
      <View style={[styles.askSend, { backgroundColor: theme.accent }]}>
        <Icon d={ICONS.next} size={20} color={theme.onAccent} />
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  page: {
    marginTop: -OVERLAP,
    borderTopLeftRadius: OVERLAP,
    borderTopRightRadius: OVERLAP,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 32,
    gap: 12,
  },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    borderWidth: 1,
    borderRadius: 22,
    paddingLeft: 20,
    paddingRight: 9,
    paddingVertical: 8,
  },
  askText: { flex: 1, fontSize: 16, lineHeight: 22 },
  askSend: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quiet: { fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0 },
})
