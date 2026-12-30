import { useState } from 'react'
import { ScrollView, StyleSheet, TextInput, View } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { useMarket } from '../home/useMarket'
import { coins } from '../money/amount'
import { chainName, findCoins, type ChainId, type Coin as ChainCoin } from '../money/chains'
import { heldOf } from '../money/held'
import { type Price } from '../money/market'
import { useTheme } from '../theme'
import { useFlag } from '../useFlag'

import { Card } from './Card'
import { Chains } from './Chains'
import { CoinRow } from './CoinRow'
import { Icon, ICONS } from './Icon'
import { Sheet } from './Sheet'
import { Text } from './Text'

/** Fewer than this can be seen at a glance. */
const SEARCHED = 6

interface Props {
  title: string
  value: ChainCoin
  open: readonly ChainId[]
  coinsOf: (chain: ChainId) => readonly string[]
  onPick: (coin: ChainCoin) => void
  onClose: () => void
  /** Whether to offer the blockchains. By default, only when there is more than one to pick. */
  chains?: boolean
}

/** Pick a coin, and the blockchain it is on when there is a choice. */
export function CoinSheet({
  title,
  value,
  open,
  coinsOf,
  onPick,
  onClose,
  chains = open.length > 1,
}: Props) {
  const theme = useTheme()
  const { session } = useAccount()
  const { market } = useMarket()
  const [hidden] = useFlag('balance-hidden')
  const [chain, setChain] = useState(value.chain)
  const [typed, setTyped] = useState('')

  const codes = open.includes(chain) ? coinsOf(chain) : []
  const searched = codes.length >= SEARCHED
  const found = searched ? findCoins(codes, typed) : codes
  const prices: Record<string, Price | undefined> = market ?? {}
  const haveOf = (code: string) => {
    const amount = chain === 'stellar' ? heldOf(session?.coins, code) : undefined
    // With none of it, its price says more.
    if (amount === undefined || amount === '0') return { have: undefined }
    return hidden === true
      ? { have: '*****', haveSaid: 'a hidden balance' }
      : { have: coins(amount, '').trim(), haveSaid: coins(amount, code) }
  }

  return (
    <Sheet title={title} onClose={onClose}>
      {(leave) => (
        <View style={styles.body}>
          {chains ? (
            <Chains
              value={chain}
              onChange={(next) => {
                setTyped('')
                setChain(next)
              }}
              open={open}
            />
          ) : null}
          {searched ? (
            <View
              style={[styles.search, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <Icon d={ICONS.search} size={18} color={theme.muted} />
              <TextInput
                accessibilityLabel="Search coins"
                value={typed}
                onChangeText={setTyped}
                placeholder="Search coins"
                placeholderTextColor={theme.muted}
                selectionColor={theme.accent}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                maxFontSizeMultiplier={1.3}
                style={[styles.typed, { color: theme.text }]}
              />
            </View>
          ) : null}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            // Steady while the blockchain changes or a search narrows it down.
            style={[styles.list, chains || searched ? styles.steady : null]}
            contentContainerStyle={styles.inside}
          >
            {!open.includes(chain) ? (
              <Quiet title={`${chainName(chain)} isn't open yet`} detail="Pick another for now." />
            ) : found.length === 0 ? (
              <Quiet title="No coin by that name" detail="Try its code, such as XLM." />
            ) : (
              <>
                <Card>
                  {found.map((code, i) => (
                    <CoinRow
                      key={`${chain} ${code}`}
                      coin={{ chain, code }}
                      chosen={value.chain === chain && value.code === code}
                      price={prices[code]}
                      {...haveOf(code)}
                      first={i === 0}
                      onPress={() => leave(() => onPick({ chain, code }))}
                    />
                  ))}
                </Card>
                {found.some((code) => prices[code] !== undefined) ? (
                  <Text color={theme.muted} style={styles.source}>
                    Prices by CoinGecko
                  </Text>
                ) : null}
              </>
            )}
          </ScrollView>
        </View>
      )}
    </Sheet>
  )
}

function Quiet({ title, detail }: { title: string; detail: string }) {
  const theme = useTheme()
  return (
    <View accessible accessibilityLiveRegion="polite" style={styles.quiet}>
      <Text weight={600} style={styles.quietTitle}>
        {title}
      </Text>
      <Text color={theme.muted} style={styles.quietDetail}>
        {detail}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  body: { flexShrink: 1, gap: 16, paddingHorizontal: 20 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 50,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    paddingHorizontal: 15,
  },
  typed: { flex: 1, paddingVertical: 10, fontFamily: 'Inter_500Medium', fontSize: 16 },
  list: { flexGrow: 0, flexShrink: 1 },
  steady: { height: 270 },
  inside: { flexGrow: 1, gap: 10 },
  source: { fontSize: 12, lineHeight: 17, paddingHorizontal: 4 },
  quiet: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 20 },
  quietTitle: { fontSize: 16, lineHeight: 22, textAlign: 'center' },
  quietDetail: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
})
