import { setStringAsync } from 'expo-clipboard'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Pressable, Share, StyleSheet, View } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { NETWORK_NAME } from '../backend'
import { Protect } from '../home/Protect'
import { CHAINS, chainName, coinsOn, type ChainId } from '../money/chains'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Chains } from '../ui/Chains'
import { Coin } from '../ui/Coin'
import { QrCode } from '../ui/QrCode'
import { Stage } from '../ui/Stage'
import { Text } from '../ui/Text'
import { useOpenChains } from '../useOpenChains'

const COPIED_MS = 2000

/** Pick a blockchain and a coin, and get the address to send it to. */
export default function Receive() {
  const theme = useTheme()
  const { session, refreshAccount } = useAccount()
  const { open, addressOn } = useOpenChains()
  const { chain: asked } = useLocalSearchParams<{ chain?: string }>()
  const [chain, setChain] = useState<ChainId>(
    () => CHAINS.find(({ id }) => id === asked)?.id ?? 'stellar'
  )
  const [code, setCode] = useState('USDC')
  const [copied, setCopied] = useState(false)
  const address = addressOn(chain)
  const network = chain === 'stellar' ? NETWORK_NAME : chainName(chain)

  useFocusEffect(
    useCallback(() => {
      // The saved address still shows without this.
      refreshAccount().catch(() => undefined)
    }, [refreshAccount])
  )
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Stage
      title="Add money"
      top={
        <View style={styles.chains}>
          <Chains
            night
            value={chain}
            open={open}
            onChange={(next) => {
              setChain(next)
              setCopied(false)
              if (!coinsOn(next).includes(code)) setCode('USDC')
            }}
          />
        </View>
      }
      footer={
        address === undefined ? undefined : (
          <View style={styles.buttons}>
            <View style={styles.button}>
              <Button
                kind="secondary"
                label="Share"
                onPress={() => void Share.share({ message: address })}
              />
            </View>
            <View style={styles.button}>
              <Button
                label={copied ? 'Copied' : 'Copy address'}
                onPress={() => void setStringAsync(address).then(() => setCopied(true))}
              />
            </View>
          </View>
        )
      }
    >
      {address === undefined ? (
        <View style={styles.closed}>
          <Text weight={600} style={styles.closedTitle}>
            {open.includes(chain) ? 'Your address is on its way' : `${network} isn't open yet`}
          </Text>
          <Text color={theme.muted} style={styles.closedText}>
            {open.includes(chain)
              ? 'Check your connection and open this again.'
              : 'Add money on Stellar for now.'}
          </Text>
        </View>
      ) : (
        <>
          <View style={[styles.coins, { backgroundColor: theme.border }]}>
            {coinsOn(chain).map((option) => {
              const selected = option === code
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityLabel={option}
                  accessibilityState={{ checked: selected }}
                  hitSlop={4}
                  onPress={() => setCode(option)}
                  style={[styles.coin, selected && { backgroundColor: theme.surface }]}
                >
                  <Coin code={option} size={20} />
                  <Text
                    weight={selected ? 600 : 500}
                    color={selected ? theme.text : theme.muted}
                    style={styles.coinText}
                  >
                    {option}
                  </Text>
                </Pressable>
              )
            })}
          </View>
          <QrCode value={address} chain={chain} size={188} />
          <Text selectable weight={500} style={styles.address}>
            {address}
          </Text>
          <Text color={theme.warn} style={styles.warning}>
            {`Send only ${code} on ${network}. Anything else may be lost for good.`}
          </Text>
          {chain === 'stellar' ? (
            <Text color={theme.muted} style={styles.note}>
              {code === 'USDC'
                ? 'From an exchange, try a small amount first. Some refuse this kind of address.'
                : `Your Home balance counts USDC only, so ${code} won't show there yet.`}
            </Text>
          ) : null}
          {session?.recoveryAdded === true ? null : <Protect />}
        </>
      )}
    </Stage>
  )
}

const styles = StyleSheet.create({
  chains: { paddingTop: 26 },
  coins: { alignSelf: 'center', flexDirection: 'row', borderRadius: 14, padding: 3 },
  coin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 38,
    borderRadius: 11,
    paddingHorizontal: 14,
  },
  coinText: { fontSize: 14, lineHeight: 20 },
  address: { fontSize: 15, lineHeight: 23, textAlign: 'center', paddingHorizontal: 16 },
  warning: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  note: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: -8 },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { flex: 1 },
  closed: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  closedTitle: { fontSize: 19, lineHeight: 26, textAlign: 'center' },
  closedText: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
})
