import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Bubble, Pill, Said } from '../chat/Bubble'
import { dollars } from '../money/amount'
import {
  FIRST_QUESTION,
  FOLLOW_UPS,
  SAMPLE_ASSETS,
  SAMPLE_LABEL,
  SAMPLE_TOTAL,
} from '../onboarding/sample'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Link } from '../ui/Link'
import { Row } from '../ui/Row'
import { Headline, Text } from '../ui/Text'

const PREPARING_MS = 1600

/** One question about a made-up account. It reads nothing, calls nothing and can't move money. */
export default function Demo() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const list = useRef<ScrollViewInstance>(null)
  const [step, setStep] = useState<'start' | 'preparing' | 'answered'>('start')
  const [asked, setAsked] = useState<number[]>([])

  useEffect(() => {
    if (step !== 'preparing') return
    const timer = setTimeout(() => setStep('answered'), PREPARING_MS)
    return () => clearTimeout(timer)
  }, [step])

  const left = FOLLOW_UPS.map((_, i) => i).filter((i) => !asked.includes(i))
  return (
    <View style={{ flex: 1, backgroundColor: theme.background, paddingTop: insets.top }}>
      <View style={[styles.head, { borderColor: theme.border }]}>
        <Text weight={500} style={styles.label}>
          {SAMPLE_LABEL}
        </Text>
        <Link label="Close" onPress={() => router.dismissTo('/')} />
      </View>
      <ScrollView
        ref={list}
        contentContainerStyle={styles.thread}
        onContentSizeChange={() => {
          if (step !== 'start') list.current?.scrollToEnd({ animated: true })
        }}
      >
        {step === 'start' ? (
          <View style={styles.start}>
            <Headline light="ask your" bold="first question." />
            <Text color={theme.muted} style={styles.text}>
              This is how you talk to Intent. Ask a sample account what it holds.
            </Text>
          </View>
        ) : (
          <Bubble mine>
            <Said mine>{FIRST_QUESTION}</Said>
          </Bubble>
        )}
        {step === 'preparing' ? (
          <>
            <Pill>Preparing your balance summary…</Pill>
            <Pill>Intent checks your account before it answers.</Pill>
          </>
        ) : null}
        {step === 'answered' ? (
          <>
            <Summary />
            <Bubble>
              <Said>Looking at a balance needs no transaction. No funds were moved.</Said>
            </Bubble>
            {asked.map((i) => (
              <FollowUp key={i} index={i} />
            ))}
          </>
        ) : null}
      </ScrollView>
      <View style={[styles.foot, { borderColor: theme.border, paddingBottom: insets.bottom + 16 }]}>
        {step === 'start' ? (
          <Button label={FIRST_QUESTION} onPress={() => setStep('preparing')} />
        ) : null}
        {step === 'answered' ? (
          <>
            {left.map((i) => (
              <Button
                key={i}
                kind="secondary"
                label={FOLLOW_UPS[i]?.question ?? ''}
                onPress={() => setAsked([...asked, i])}
              />
            ))}
            <Button label="Create your account" onPress={() => router.replace('/create')} />
          </>
        ) : null}
      </View>
    </View>
  )
}

function Summary() {
  const theme = useTheme()
  return (
    <View style={[styles.summary, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text color={theme.muted} style={styles.text}>
        Sample balance
      </Text>
      <Text weight={600} style={styles.total}>
        {dollars(SAMPLE_TOTAL)}
      </Text>
      {SAMPLE_ASSETS.map(({ code, name, network, amount, usd }) => (
        <Row
          key={code}
          title={name}
          detail={`${amount} ${code} on ${network}`}
          end={dollars(usd)}
        />
      ))}
    </View>
  )
}

function FollowUp({ index }: { index: number }) {
  const follow = FOLLOW_UPS[index]
  if (follow === undefined) return null
  return (
    <>
      <Bubble mine>
        <Said mine>{follow.question}</Said>
      </Bubble>
      <Bubble>
        <Said>{follow.answer}</Said>
      </Bubble>
    </>
  )
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  label: { fontSize: 14, flexShrink: 1 },
  thread: { flexGrow: 1, gap: 14, paddingHorizontal: 20, paddingVertical: 24 },
  start: { flexGrow: 1, justifyContent: 'center', gap: 12 },
  text: { fontSize: 15, lineHeight: 22 },
  summary: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 6 },
  total: { fontSize: 38, lineHeight: 46, letterSpacing: -1 },
  foot: { gap: 10, borderTopWidth: 1, paddingHorizontal: 20, paddingTop: 14 },
})
