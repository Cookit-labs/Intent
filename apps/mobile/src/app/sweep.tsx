import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { sweep } from '../backend'
import { atLeast, coins as amountOf, dollars, fromUnits, toUnits } from '../money/amount'
import { chainName } from '../money/chains'
import {
  gained,
  movable,
  settled,
  SMALL_USD,
  total,
  type Move,
  type SmallCoin,
} from '../sweep/sweep'
import { useTheme } from '../theme'
import { Approve } from '../ui/Approve'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { CoinOn } from '../ui/Coin'
import { Icon, ICONS } from '../ui/Icon'
import { Notice } from '../ui/Notice'
import { Section } from '../ui/Section'
import { Amount, Have, Picked, Side } from '../ui/Side'
import { Stage } from '../ui/Stage'
import { SLIPPAGE_BPS } from '../ui/SwapDetails'
import { Text } from '../ui/Text'
import { useSendSounds, type SendSounds } from '../useSendSounds'
import { useTask } from '../useTask'

const XLM = { chain: 'stellar', code: 'XLM' } as const
const CHECK_MS = 1200

/** Two decimals, cut and never rounded up. */
const brief = (xlm: string) => dollars(xlm).slice(1)

/** Everything small, on every blockchain, turned into XLM with one approval. */
export default function Sweep() {
  const theme = useTheme()
  const { refreshAccount } = useAccount()
  const sounds = useSendSounds()
  const { busy, problem, run } = useTask()
  const [coins, setCoins] = useState<SmallCoin[]>()
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set())
  const [held, setHeld] = useState(false)
  const [sweepId, setSweepId] = useState<string>()

  useEffect(() => run(async () => setCoins(await sweep.coins())), [run])

  const all = coins ?? []
  const picked = movable(all).filter(({ id }) => !left.has(id))
  const stuck = all.filter(({ why }) => why !== undefined)
  const { usd, xlm } = total(all, new Set(picked.map(({ id }) => id)))

  if (sweepId !== undefined) return <Moving sweepId={sweepId} coins={picked} sounds={sounds} />

  const turn = (id: string) => {
    const next = new Set(left)
    if (!next.delete(id)) next.add(id)
    setLeft(next)
  }
  return (
    <Stage
      title="Small coins"
      top={
        <Side label="You get about" night>
          <Amount night>{brief(xlm)}</Amount>
          <Have>{picked.length === 0 ? undefined : `From ${dollars(usd)} in small coins`}</Have>
          <Picked coin={XLM} night />
        </Side>
      }
      footer={
        coins === undefined ? (
          <>
            <Notice problem={problem} />
            {problem === undefined ? null : (
              <Button
                label="Try again"
                busy={busy}
                onPress={() => run(async () => setCoins(await sweep.coins()))}
              />
            )}
          </>
        ) : null
      }
    >
      {coins === undefined ? (
        problem === undefined ? (
          <ActivityIndicator color={theme.muted} style={styles.wait} />
        ) : null
      ) : movable(all).length === 0 ? (
        <Text color={theme.muted} style={styles.note}>
          {`Nothing to gather. Coins worth less than ${dollars(String(SMALL_USD))} show up here.`}
        </Text>
      ) : (
        <>
          <Card>
            {movable(all).map((coin) => {
              const on = !left.has(coin.id)
              return (
                <Pressable
                  key={coin.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${coin.code} on ${chainName(coin.chain)}, ${dollars(coin.usd)}`}
                  accessibilityState={{ checked: on }}
                  disabled={held}
                  onPress={() => turn(coin.id)}
                  style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <CoinLine
                    coin={coin}
                    title={dollars(coin.usd)}
                    detail={`${brief(coin.xlm)} XLM`}
                  />
                  <View
                    style={[styles.tick, { backgroundColor: on ? theme.accent : theme.border }]}
                  >
                    {on ? <Icon d={ICONS.check} size={14} color={theme.onAccent} /> : null}
                  </View>
                </Pressable>
              )
            })}
          </Card>
          <Approve
            key={picked.map(({ id }) => id).join()}
            spend={{
              action: 'sweep',
              coins: picked.map((coin) => ({
                id: coin.id,
                leastXlm: fromUnits(atLeast(toUnits(coin.xlm).toString(), SLIPPAGE_BPS)),
              })),
            }}
            swipe={{ label: `${brief(xlm)} XLM`, coin: 'XLM', verb: 'get' }}
            disabled={picked.length === 0}
            sounds={sounds}
            onHold={setHeld}
            onDone={(receipt) => {
              setSweepId(receipt.sweepId ?? '')
              refreshAccount().catch(() => undefined)
            }}
          />
          <Text color={theme.muted} style={styles.note}>
            Each coin is swapped on its own. If one can&apos;t be, you keep that coin.
          </Text>
        </>
      )}
      {stuck.length === 0 ? null : (
        <Section title="Not worth moving">
          <Card>
            {stuck.map((coin) => (
              <View key={coin.id} style={styles.row}>
                <CoinLine coin={coin} title={dollars(coin.usd)} under={coin.why} />
              </View>
            ))}
          </Card>
        </Section>
      )}
    </Stage>
  )
}

/** Each coin on its way, and the XLM adding up. It carries on when the screen is left. */
function Moving({
  sweepId,
  coins,
  sounds,
}: {
  sweepId: string
  coins: SmallCoin[]
  sounds: SendSounds
}) {
  const theme = useTheme()
  const [moves, setMoves] = useState<Move[]>([])
  const over = settled(moves)
  const got = gained(moves)

  useEffect(() => {
    if (over) return
    let gone = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async () => {
      // A missed answer changes nothing: the next one says how far it is.
      const next = await sweep.moves(sweepId).catch(() => undefined)
      if (gone) return
      if (next !== undefined) setMoves(next)
      timer = setTimeout(() => void check(), CHECK_MS)
    }
    void check()
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [sweepId, over])

  useEffect(() => {
    if (over) sounds.sent()
  }, [over, sounds])

  return (
    <Stage
      title="Small coins"
      onBack={() => router.dismissTo('/home')}
      top={
        <Side label={over ? 'You got' : 'You have so far'} night>
          <Amount night>{brief(got)}</Amount>
          <Have>{over ? 'It is on Stellar now' : 'You can leave. This carries on.'}</Have>
          <Picked coin={XLM} night />
        </Side>
      }
      footer={
        over ? (
          <>
            {toUnits(got) === 0n ? null : (
              <Button
                label="Send my XLM"
                onPress={() =>
                  router.replace({ pathname: '/send', params: { asset: 'XLM', amount: got } })
                }
              />
            )}
            <Button kind="soft" label="Done" onPress={() => router.dismissTo('/home')} />
          </>
        ) : null
      }
    >
      <Card>
        {coins.map((coin) => {
          const move = moves.find(({ id }) => id === coin.id)
          return (
            <View key={coin.id} style={styles.row} accessibilityLiveRegion="polite">
              <CoinLine
                coin={coin}
                under={
                  move?.state === 'returned' ? "Couldn't be swapped. You still have it" : undefined
                }
                title={
                  move?.state === 'done'
                    ? `+${brief(move.xlm ?? '0')} XLM`
                    : amountOf(coin.amount, '').trim()
                }
              />
              {move?.state === 'done' ? (
                <View style={[styles.tick, { backgroundColor: theme.accent }]}>
                  <Icon d={ICONS.check} size={14} color={theme.onAccent} />
                </View>
              ) : move?.state === 'returned' ? (
                <View style={styles.tick} />
              ) : (
                <ActivityIndicator size="small" color={theme.muted} style={styles.tick} />
              )}
            </View>
          )
        })}
      </Card>
    </Stage>
  )
}

function CoinLine({
  coin,
  title,
  detail,
  under = `on ${chainName(coin.chain)}`,
}: {
  coin: SmallCoin
  title: string
  detail?: string
  under?: string | undefined
}) {
  const theme = useTheme()
  return (
    <>
      <CoinOn coin={coin} size={42} />
      <View style={styles.name}>
        <Text weight={600} style={styles.title}>
          {coin.code}
        </Text>
        <Text color={theme.muted} style={styles.detail}>
          {under}
        </Text>
      </View>
      <View style={styles.end}>
        <Text weight={600} style={styles.title}>
          {title}
        </Text>
        {detail === undefined ? null : (
          <Text color={theme.muted} style={styles.detail}>
            {detail}
          </Text>
        )}
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  wait: { marginTop: 40 },
  note: { fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 66, paddingVertical: 8 },
  name: { flex: 1, gap: 1 },
  end: { alignItems: 'flex-end', gap: 1 },
  title: { fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'] },
  detail: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  tick: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
})
