import { Image, View } from 'react-native'

import avalanche from '../../assets/chains/avalanche.webp'
import monad from '../../assets/chains/monad.webp'
import near from '../../assets/chains/near.webp'
import solana from '../../assets/chains/solana.webp'
import stellar from '../../assets/chains/stellar.webp'
import sui from '../../assets/chains/sui.webp'
import btc from '../../assets/coins/btc.webp'
import eth from '../../assets/coins/eth.webp'
import usdc from '../../assets/coins/usdc.webp'
import usdt from '../../assets/coins/usdt.webp'
import xlm from '../../assets/coins/xlm.webp'
import aapl from '../../assets/stocks/aapl.webp'
import amzn from '../../assets/stocks/amzn.webp'
import googl from '../../assets/stocks/googl.webp'
import meta from '../../assets/stocks/meta.webp'
import msft from '../../assets/stocks/msft.webp'
import nvda from '../../assets/stocks/nvda.webp'
import spy from '../../assets/stocks/spy.webp'
import tsla from '../../assets/stocks/tsla.webp'
import { coinsOn, type ChainId, type Coin as ChainCoin } from '../money/chains'
import { useTheme } from '../theme'

import { Text } from './Text'

export const CHAIN_LOGOS: Record<ChainId, typeof usdc> = {
  stellar,
  solana,
  sui,
  near,
  avalanche,
  monad,
}

const LOGOS: Record<string, typeof usdc> = {
  USDC: usdc,
  USDT: usdt,
  XLM: xlm,
  BTC: btc,
  ETH: eth,
  SOL: solana,
  SUI: sui,
  NEAR: near,
  AVAX: avalanche,
  MON: monad,
  AAPLx: aapl,
  NVDAx: nvda,
  TSLAx: tsla,
  AMZNx: amzn,
  GOOGLx: googl,
  METAx: meta,
  MSFTx: msft,
  SPYx: spy,
}

/** A coin's own logo, or its first letter when we don't have one. */
export function Coin({ code, size = 40 }: { code: string; size?: number }) {
  const theme = useTheme()
  const logo = LOGOS[code]
  const shape = { width: size, height: size, borderRadius: size / 2 }
  if (logo !== undefined) {
    return (
      <Image source={logo} accessible={false} style={[shape, { backgroundColor: '#ffffff' }]} />
    )
  }
  return (
    <View
      style={[
        shape,
        { backgroundColor: theme.border, alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <Text weight={600} maxFontSizeMultiplier={1} style={{ fontSize: size * 0.4 }}>
        {code.slice(0, 1)}
      </Text>
    </View>
  )
}

/** What was given, tucked behind what was received. */
export function CoinPair({ from, to }: { from: string; to: string }) {
  const theme = useTheme()
  return (
    <View style={{ width: 46, height: 46 }}>
      <Coin code={from} size={30} />
      <View
        style={{
          position: 'absolute',
          right: 0,
          bottom: 0,
          padding: 2,
          borderRadius: 16,
          backgroundColor: theme.surface,
        }}
      >
        <Coin code={to} size={26} />
      </View>
    </View>
  )
}

/** A coin with the blockchain it is on tucked into its corner, unless it is that blockchain's own. */
export function CoinOn({ coin, size = 40 }: { coin: ChainCoin; size?: number }) {
  const badge = size * 0.46
  if (coinsOn(coin.chain).at(-1) === coin.code) return <Coin code={coin.code} size={size} />
  return (
    <View style={{ width: size, height: size }}>
      <Coin code={coin.code} size={size} />
      <Image
        source={CHAIN_LOGOS[coin.chain]}
        accessible={false}
        style={{
          position: 'absolute',
          right: -4,
          bottom: -4,
          width: badge,
          height: badge,
          borderRadius: badge / 2,
          borderWidth: 1.5,
          borderColor: '#ffffff',
          backgroundColor: '#ffffff',
        }}
      />
    </View>
  )
}
