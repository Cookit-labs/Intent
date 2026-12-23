import { Pressable, StyleSheet, View } from 'react-native'

import { useTheme } from '../theme'
import { Text } from '../ui/Text'

import { Avatar } from './Avatar'
import { Bubble, Pill, Said } from './Bubble'
import type { Entry, RaceState } from './race-state'

interface Props {
  race: RaceState
  /** Whether a plan can still be picked. */
  open: boolean
  onPick: (entry: Entry) => void
}

/** The agents' answers as they land, and which one is recommended. */
export function Race({ race, open, onPick }: Props) {
  const theme = useTheme()
  const { entries, done, error, unanimous, winner } = race
  const failed = entries.filter((entry) => entry.state === 'failed')
  const best = entries.find((entry) => entry.agent.key === winner)
  // Only offer a choice when there is one: a plan without a quote can't be picked.
  const answered = entries.filter((entry) => entry.state === 'answered')
  const choice = answered.length > 1 && answered.every((entry) => entry.quote !== undefined)
  return (
    <View style={styles.race}>
      {entries.length === 0 && !done ? <Pill>Asking the agents…</Pill> : null}
      {entries.map((entry) => {
        if (entry.state === 'failed') return null
        const { agent, state, reasoning, price, quote } = entry
        const recommended = done && unanimous !== true && agent.key === winner
        return (
          <View key={agent.key} style={styles.agent}>
            <View style={styles.name}>
              <Text weight={600} style={styles.small}>
                {agent.name}
              </Text>
              {recommended ? (
                <View style={[styles.badge, { backgroundColor: theme.accent }]}>
                  <Text weight={500} color={theme.onAccent} style={styles.badgeText}>
                    Recommended
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={styles.line}>
              <Avatar agent={agent.key} faded={state === 'thinking'} />
              <Bubble wide={state === 'answered'}>
                <Said>{state === 'thinking' ? 'Thinking…' : (reasoning ?? '')}</Said>
                {state === 'answered' ? (
                  <View style={[styles.end, { borderColor: theme.bubbleBorder }]}>
                    <Text weight={600} color={theme.onBubbleAgent} style={styles.price}>
                      {quote === undefined
                        ? "This plan waits for a price, which the phone can't do yet."
                        : price}
                    </Text>
                    {quote !== undefined && done && open ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Review ${agent.name}'s plan`}
                        hitSlop={8}
                        onPress={() => onPick(entry)}
                        style={({ pressed }) => [
                          styles.review,
                          {
                            backgroundColor: recommended ? theme.accent : 'transparent',
                            borderColor: recommended ? theme.accent : theme.bubbleBorder,
                            opacity: pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text
                          weight={500}
                          color={recommended ? theme.onAccent : theme.onBubbleAgent}
                          style={styles.small}
                        >
                          Review
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </Bubble>
            </View>
          </View>
        )
      })}
      {error === undefined ? null : <Pill>{error}</Pill>}
      {done && error === undefined && best !== undefined ? (
        <Pill>
          {(unanimous === true ? 'The agents agree.' : `${best.agent.name} found the best price.`) +
            (choice ? ' You can pick any of them.' : '')}
        </Pill>
      ) : null}
      {done && error === undefined && failed.length > 0 ? (
        <Pill>{`${failed.map((entry) => entry.agent.name).join(', ')} did not answer.`}</Pill>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  race: { gap: 16 },
  agent: { gap: 4 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 50 },
  small: { fontSize: 13 },
  badge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 11 },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  end: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderTopWidth: 1,
    paddingTop: 10,
  },
  price: { flex: 1, fontSize: 13, lineHeight: 18 },
  review: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8 },
})
