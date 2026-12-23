import type { ChainSlug } from '@intent/types'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { Intro } from './src/Intro'
import { Mark } from './src/Mark'
import { useTheme, type Theme } from './src/theme'

const CHAIN: ChainSlug = 'stellar'

const ACTIONS = [
  { label: 'Send', d: 'M5 12h14M13 6l6 6-6 6' },
  { label: 'Bills', d: 'M13 3 5 14h6l-1 7 8-11h-6l1-7z' },
  {
    label: 'Airtime',
    d: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  },
  { label: 'Off-ramp', d: 'M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18' },
]

export default function App() {
  const theme = useTheme()
  const [introDone, setIntroDone] = useState(false)
  const finish = useCallback(() => setIntroDone(true), [])

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Home theme={theme} />
      {introDone ? null : <Intro theme={theme} onDone={finish} />}
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
    </View>
  )
}

function Home({ theme }: { theme: Theme }) {
  return (
    <View style={styles.home}>
      <Mark size={44} color={theme.mark} />

      <View style={styles.middle}>
        <Text style={[styles.title, { color: theme.text }]}>
          a neobank you can <Text style={styles.bold}>talk to.</Text>
        </Text>
        <Text style={[styles.body, { color: theme.muted }]}>
          Hold dollars, pay your bills and send naira to anyone. Just tell Intent what you need.
        </Text>

        <View style={styles.actions}>
          {ACTIONS.map(({ label, d }) => (
            <View key={label} style={styles.action}>
              <View
                style={[
                  styles.iconWrap,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Svg
                  width={22}
                  height={22}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={theme.icon}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <Path d={d} />
                </Svg>
              </View>
              <Text style={[styles.actionLabel, { color: theme.text }]}>{label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.buttons}>
        <Pressable
          style={({ pressed }) => [
            styles.primary,
            { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Text style={[styles.primaryText, { color: theme.onAccent }]}>Create your account</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.secondary,
            { borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text style={[styles.secondaryText, { color: theme.text }]}>I already have one</Text>
        </Pressable>
        <Text style={[styles.note, { color: theme.muted }]}>
          Mobile beta, built on {CHAIN === 'stellar' ? 'Stellar' : CHAIN}.
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  home: {
    flex: 1,
    paddingHorizontal: 28,
    paddingTop: 72,
    paddingBottom: 40,
    justifyContent: 'space-between',
  },
  middle: { gap: 16 },
  title: { fontSize: 40, lineHeight: 44, fontWeight: '300', letterSpacing: -1.2 },
  bold: { fontWeight: '700' },
  body: { fontSize: 17, lineHeight: 25 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  action: { alignItems: 'center', gap: 8 },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: { fontSize: 13 },
  buttons: { gap: 12 },
  primary: { height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '600' },
  secondary: {
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 16, fontWeight: '500' },
  note: { fontSize: 13, textAlign: 'center', marginTop: 4 },
})
