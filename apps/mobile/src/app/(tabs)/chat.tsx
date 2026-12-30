import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useAccount } from '../../account/AccountProvider'
import { toProblem } from '../../account/errors'
import { money, writeOut } from '../../backend'
import { Bubble, Pill, Said } from '../../chat/Bubble'
import { PayCard } from '../../chat/PayCard'
import { Race } from '../../chat/Race'
import { Recorder } from '../../chat/Recorder'
import { VoiceBubble } from '../../chat/VoiceBubble'
import { MAX_MESSAGE } from '../../chat/heard'
import { askWhich, optionsFor, priced, readPay, readReply, type Pending } from '../../chat/pay'
import {
  EMPTY_RACE,
  endRace,
  raceReducer,
  readFrames,
  type Entry,
  type RaceState,
} from '../../chat/race-state'
import { discard, type VoiceNote } from '../../chat/transcribe'
import { understand, type Answer, type Turn } from '../../chat/understand'
import { coins, dollars } from '../../money/amount'
import type { Quote } from '../../money/api'
import { shortAddress } from '../../money/recipient'
import type { Place } from '../../people/people'
import { usePeople } from '../../people/usePeople'
import { useTheme } from '../../theme'
import { Approve } from '../../ui/Approve'
import { Button } from '../../ui/Button'
import { Icon, ICONS } from '../../ui/Icon'
import { SLIPPAGE_BPS, SwapDetails } from '../../ui/SwapDetails'
import { Headline, Text } from '../../ui/Text'
import { useSendSounds, type SendSounds } from '../../useSendSounds'

/** Longer than any agent is given, so this only ends a connection that has gone quiet. */
const RACE_MS = 120_000

const EXAMPLES = ['Swap 50 XLM to USDC', 'Off-ramp 20 USDC to my bank', "What's my balance?"]

type Item =
  | { kind: 'me'; text: string }
  | { kind: 'intent'; text: string }
  | { kind: 'voice'; note: VoiceNote; problem?: string }
  | { kind: 'race'; race: RaceState }
  | { kind: 'swap'; quote: Quote; raceId?: string | undefined; done: boolean }
  | { kind: 'pay'; pending: Pending; asset: string; amount?: string; note?: string }
  | Extract<Answer, { kind: 'send' | 'offramp' }>

/** Opens the payment filled in. It still has to be checked and approved there. */
function openPlace(place: Place, asset: string, amount: string | undefined) {
  if (place.kind === 'wallet') {
    router.push({
      pathname: '/send',
      params: { asset, to: place.to, ...(amount === undefined ? {} : { amount }) },
    })
    return
  }
  router.push({
    pathname: '/off-ramp',
    params: {
      bankCode: place.code,
      bankName: place.bank,
      account: place.number,
      ...(amount === undefined || asset !== 'USDC' ? {} : { amount }),
    },
  })
}

export default function Chat() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { refreshAccount, session } = useAccount()
  const [items, setItems] = useState<Item[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef<ScrollViewInstance>(null)
  /** The open question and its answers, read together. Empty once something is settled. */
  const open = useRef<Turn[]>([])
  /** What was said before that, so a follow-up makes sense. */
  const history = useRef<Turn[]>([])
  const running = useRef(false)
  const abort = useRef(new AbortController())
  const { people } = usePeople()
  const sounds = useSendSounds()
  /** A payment by name that still needs an answer, and how it was priced. */
  const pending = useRef<{ of: Pending; asset: string; amount?: string } | undefined>(undefined)
  const [recording, setRecording] = useState(false)
  const [voiceProblem, setVoiceProblem] = useState<string>()
  // Leaving the tab doesn't unmount it, and the mic must never stay on out of sight.
  useFocusEffect(useCallback(() => () => setRecording(false), []))

  useEffect(() => {
    const controller = new AbortController()
    abort.current = controller
    return () => controller.abort()
  }, [])

  const add = (item: Item) => setItems((all) => [...all, item])
  const replace = (index: number, change: (item: Item) => Item) =>
    setItems((all) => all.map((item, i) => (i === index ? change(item) : item)))

  async function send(text: string) {
    const said = text.trim()
    if (said === '' || running.current) return
    running.current = true
    setVoiceProblem(undefined)
    setBusy(true)
    setDraft('')
    add({ kind: 'me', text: said })
    await reply(said)
  }

  /** Writes out what was said, which then goes the same way as a typed message. */
  async function hear(note: VoiceNote) {
    setRecording(false)
    if (running.current) return
    running.current = true
    setBusy(true)
    const show = (item: Item) =>
      setItems((all) =>
        all.some((each) => each.kind === 'voice' && each.note === note)
          ? all.map((each) => (each.kind === 'voice' && each.note === note ? item : each))
          : [...all, item]
      )
    show({ kind: 'voice', note })
    let said: string
    try {
      said = await writeOut(note)
    } catch (e) {
      show({ kind: 'voice', note, problem: toProblem(e).message })
      running.current = false
      setBusy(false)
      return
    }
    discard(note.uri)
    show({ kind: 'me', text: said })
    await reply(said)
  }

  async function reply(said: string) {
    const turns: Turn[] = [...open.current, { role: 'user', content: said }]
    try {
      if (await answered(said)) return
      const answer = await understand(money, turns, history.current, session?.address, people)
      await act(answer, turns)
    } catch (e) {
      add({ kind: 'intent', text: toProblem(e).message })
      // The message can be sent again as it was.
      setDraft((now) => (now === '' ? said : now))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  /** Takes a message as the answer about a payment by name, if that is what it is. */
  async function answered(said: string): Promise<boolean> {
    const waiting = pending.current
    pending.current = undefined
    if (waiting === undefined || readPay(said) !== undefined) return false
    const reply = readReply(waiting.of, said)
    if (reply === undefined) return false
    if (reply.kind === 'open') {
      openPlace(reply.option.place, waiting.asset, waiting.amount)
      add({ kind: 'intent', text: 'Opened. Check it before you send.' })
    } else if (reply.kind === 'none') {
      add({ kind: 'intent', text: 'Okay. Nothing was sent.' })
    } else await choose(reply.pending)
    return true
  }

  /** Asks who and where. A name alone never sends anything. */
  async function choose(of: Pending) {
    const { pay } = of
    if (pay.amount === undefined) {
      const [first] = of.people
      const who = of.people.length === 1 && first !== undefined ? first.name : pay.who
      add({ kind: 'intent', text: `How much do you want to send to ${who}?` })
      pending.current = { of, asset: pay.unit }
      return
    }
    const options = optionsFor(pay, of.people)
    const needsRate =
      pay.unit === 'NGN' ||
      pay.into === 'bank' ||
      options.some(({ place }) => place.kind === 'bank')
    const rate = needsRate ? await money.rate().catch(() => undefined) : undefined
    const { asset, amount, note } = priced(pay, options, rate)
    const cost = { asset, ...(amount === undefined ? {} : { amount }) }
    add({ kind: 'intent', text: askWhich(pay, of.people) })
    add({ kind: 'pay', pending: of, ...cost, ...(note === undefined ? {} : { note }) })
    if (options.length > 0) pending.current = { of, ...cost }
  }

  async function act(answer: Answer, turns: Turn[]) {
    if (answer.kind === 'say') {
      add({ kind: 'intent', text: answer.text })
      const next: Turn[] = [...turns, { role: 'assistant', content: answer.text }]
      open.current = answer.asked === true ? next : []
      if (answer.asked !== true) history.current = [...history.current, ...next].slice(-8)
      return
    }
    open.current = []
    if (answer.kind === 'balance') {
      const { balanceUsd } = await refreshAccount()
      add({
        kind: 'intent',
        text:
          balanceUsd === undefined
            ? "I can't read your balance right now."
            : `You have ${dollars(balanceUsd)}, held as USDC.`,
      })
      return
    }
    if (answer.kind === 'pay') {
      await choose({ pay: answer.pay, people: answer.people })
      return
    }
    if (answer.kind === 'race') {
      history.current = []
      await runRace(answer.body)
      return
    }
    add(answer)
  }

  async function runRace(body: Record<string, unknown>) {
    let race = EMPTY_RACE
    const show = (next: RaceState) => {
      race = next
      setItems((all) => {
        const last = all.length - 1
        return all[last]?.kind === 'race'
          ? all.map((item, i) => (i === last ? { kind: 'race', race: next } : item))
          : [...all, { kind: 'race', race: next }]
      })
    }
    add({ kind: 'race', race })
    const stop = new AbortController()
    const end = () => stop.abort()
    abort.current.signal.addEventListener('abort', end)
    const timer = setTimeout(end, RACE_MS)
    try {
      const response = await money.compete(body, stop.signal)
      if (response.body !== null) {
        await readFrames(response.body, (frame) => show(raceReducer(race, frame)))
      }
      show(endRace(race))
    } catch (e) {
      // Plans that already arrived are still good.
      const answered = race.entries.some((entry) => entry.state === 'answered')
      show(answered ? endRace(race) : { ...race, done: true, error: toProblem(e).message })
    } finally {
      clearTimeout(timer)
      abort.current.signal.removeEventListener('abort', end)
    }
  }

  function pick({ quote }: Entry, raceId: string | undefined) {
    if (quote !== undefined) add({ kind: 'swap', quote, raceId, done: false })
  }

  const empty = draft.trim() === ''
  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top }}
    >
      <ScrollView
        ref={list}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.thread}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
      >
        {items.length === 0 ? (
          <View style={styles.start}>
            <Headline light="just tell intent" bold="what you need." />
            {EXAMPLES.map((example) => (
              <Button
                key={example}
                kind="secondary"
                label={example}
                onPress={() => void send(example)}
              />
            ))}
          </View>
        ) : null}
        {items.map((item, i) => (
          // The list only grows, so a position always names the same item.
          <ThreadItem
            key={i}
            item={item}
            latest={i === items.length - 1}
            onPick={pick}
            onRetry={(note) => void hear(note)}
            sounds={sounds}
            onDone={() => {
              sounds.sent()
              replace(i, (now) => (now.kind === 'swap' ? { ...now, done: true } : now))
              // Home reads it again anyway, so a failure here needs no words.
              refreshAccount().catch(() => undefined)
            }}
            onDrop={() =>
              replace(i, () => ({ kind: 'intent', text: 'Okay. Nothing was swapped.' }))
            }
          />
        ))}
        {busy && !['race', 'voice'].includes(items[items.length - 1]?.kind ?? '') ? (
          <Pill>Reading…</Pill>
        ) : null}
      </ScrollView>
      {voiceProblem === undefined ? null : (
        <Text accessibilityLiveRegion="polite" color={theme.muted} style={styles.problem}>
          {voiceProblem}
        </Text>
      )}
      <View style={[styles.composer, { borderColor: theme.border }]}>
        {recording ? (
          <Recorder
            onSend={(note) => void hear(note)}
            onClose={(problem) => {
              setRecording(false)
              setVoiceProblem(problem)
            }}
          />
        ) : (
          <>
            <TextInput
              accessibilityLabel="Message"
              value={draft}
              onChangeText={setDraft}
              placeholder="Ask Intent anything"
              placeholderTextColor={theme.muted}
              selectionColor={theme.accent}
              maxLength={MAX_MESSAGE}
              multiline
              style={[
                styles.input,
                {
                  color: theme.text,
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={empty ? 'Record a voice message' : 'Send message'}
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => {
                if (!empty) {
                  void send(draft)
                  return
                }
                setVoiceProblem(undefined)
                setRecording(true)
              }}
              style={[
                styles.sendButton,
                { backgroundColor: theme.accent, opacity: busy ? 0.5 : 1 },
              ]}
            >
              <Icon d={empty ? ICONS.mic : ICONS.next} color={theme.onAccent} />
            </Pressable>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  )
}

function ThreadItem({
  item,
  latest,
  sounds,
  onPick,
  onRetry,
  onDone,
  onDrop,
}: {
  item: Item
  latest: boolean
  sounds: SendSounds
  onPick: (entry: Entry, raceId: string | undefined) => void
  onRetry: (note: VoiceNote) => void
  onDone: () => void
  onDrop: () => void
}) {
  const theme = useTheme()
  if (item.kind === 'me' || item.kind === 'intent') {
    const mine = item.kind === 'me'
    return (
      <Bubble mine={mine}>
        <Said mine={mine}>{item.text}</Said>
      </Bubble>
    )
  }
  if (item.kind === 'voice') {
    const { note, problem } = item
    return <VoiceBubble note={note} problem={problem} onRetry={() => onRetry(note)} />
  }
  if (item.kind === 'race') {
    // Only the newest race can be acted on: an older price is no longer real.
    return <Race race={item.race} open={latest} onPick={(entry) => onPick(entry, item.race.id)} />
  }
  if (item.kind === 'pay') {
    const { asset, amount, pending } = item
    return (
      <PayCard
        pending={pending}
        asset={asset}
        amount={amount === undefined ? undefined : coins(amount, asset)}
        note={item.note}
        onPick={({ place }) => openPlace(place, asset, amount)}
        onOther={() =>
          router.push({
            pathname: pending.pay.into === 'bank' ? '/off-ramp' : '/send',
            params: {
              ...(pending.pay.into === 'bank' ? {} : { asset }),
              ...(amount === undefined || (pending.pay.into === 'bank' && asset !== 'USDC')
                ? {}
                : { amount }),
            },
          })
        }
      />
    )
  }
  return (
    <View style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}>
      {item.kind === 'swap' ? (
        <>
          <Text weight={600} style={styles.title}>
            {item.done ? 'Swap done' : 'Review your swap'}
          </Text>
          <SwapDetails quote={item.quote} />
          {item.done ? null : (
            <Approve
              spend={{ action: 'swap', quote: item.quote, slippageBps: SLIPPAGE_BPS }}
              raceId={item.raceId}
              sounds={sounds}
              onDone={onDone}
              onEdit={onDrop}
            />
          )}
        </>
      ) : item.kind === 'send' ? (
        <>
          <Text weight={600} style={styles.title}>
            {`Send ${coins(item.amount, item.asset)} to ${shortAddress(item.to)}`}
          </Text>
          <Button
            label="Review and send"
            onPress={() => {
              const { asset, amount, to } = item
              router.push({ pathname: '/send', params: { asset, amount, to } })
            }}
          />
        </>
      ) : (
        <>
          <Text weight={600} style={styles.title}>
            {item.amount === undefined
              ? 'Off-ramp to a Nigerian bank'
              : `Off-ramp ${coins(item.amount, 'USDC')} to a Nigerian bank`}
          </Text>
          <Button
            label="Choose the bank"
            onPress={() =>
              router.push({
                pathname: '/off-ramp',
                params: item.amount === undefined ? {} : { amount: item.amount },
              })
            }
          />
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  thread: { flexGrow: 1, gap: 14, paddingHorizontal: 20, paddingVertical: 24 },
  start: { flexGrow: 1, justifyContent: 'center', gap: 12 },
  card: { borderWidth: 1, borderRadius: 24, padding: 16, gap: 12 },
  title: { fontSize: 17, lineHeight: 24 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  problem: { paddingHorizontal: 20, paddingBottom: 10, fontSize: 14, lineHeight: 20 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
  },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
