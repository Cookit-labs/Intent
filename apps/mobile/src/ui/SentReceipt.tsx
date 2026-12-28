import { setStringAsync } from 'expo-clipboard'
import { useEffect, useState, type ReactNode } from 'react'
import { Image, Pressable, Share, StyleSheet, View } from 'react-native'

import { coins } from '../money/amount'
import { feeLabel, feeOn } from '../money/fee'
import { shortAddress } from '../money/recipient'
import { useTheme } from '../theme'

import { Avatar } from './Avatar'
import { Button } from './Button'
import { CHAIN_LOGOS } from './Coin'
import { Icon, ICONS } from './Icon'
import { SavePerson } from './SavePerson'
import { Text } from './Text'
import { openTx } from './explore'

const COPIED_MS = 2000

export interface Receipt {
  amount: string
  asset: string
  /** About what it is worth, such as "$50.00", when a price is known. */
  worth: string | undefined
  /** The name that was typed, when it wasn't the address itself. */
  name: string | undefined
  address: string
  /** What to save them by, when it isn't the address: a `.xlm` name can move. */
  saveAs: string | undefined
  hash: string | undefined
}

export function SentReceipt({
  amount,
  asset,
  worth,
  name,
  address,
  saveAs,
  hash,
  onDone,
}: Receipt & { onDone: () => void }) {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  const [time] = useState(() =>
    new Date().toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    })
  )
  const { fee, total } = feeOn(amount)
  const onOpen = openTx(hash)
  const share = () => {
    const lines = [
      `Sent ${coins(amount, asset)} on Stellar`,
      `To: ${name === undefined ? address : `${name} (${address})`}`,
      `Fee: ${feeLabel(fee, asset)}`,
      `Total: ${coins(total, asset)}`,
      `Time: ${time}`,
      ...(hash === undefined ? [] : [`Transaction ID: ${hash}`]),
    ]
    Share.share({ message: lines.join('\n') }).catch(() => undefined)
  }

  return (
    <View style={styles.receipt}>
      <View accessible accessibilityLiveRegion="polite" style={styles.head}>
        <Text weight={500} color={theme.muted} style={styles.label}>
          You sent
        </Text>
        <Text
          weight={600}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.15}
          style={styles.amount}
        >
          {coins(amount, asset)}
        </Text>
        {worth === undefined ? null : (
          <Text color={theme.muted} style={styles.worth}>
            {worth}
          </Text>
        )}
      </View>

      <View style={[styles.rows, { borderColor: theme.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`To ${name ?? shortAddress(address)}`}
          accessibilityHint="Shows the full address"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((now) => !now)}
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text color={theme.muted} style={styles.text}>
            To
          </Text>
          <View style={styles.end}>
            <Avatar address={address} size={24} />
            <Text weight={500} numberOfLines={1} style={[styles.text, styles.shrink]}>
              {name ?? shortAddress(address)}
            </Text>
            <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
              <Icon d={ICONS.chevron} size={14} color={theme.muted} />
            </View>
          </View>
        </Pressable>
        {open ? (
          <View style={[styles.full, { backgroundColor: theme.background }]}>
            <Text selectable style={styles.address}>
              {address}
            </Text>
            <Copy text={address} what="address" />
          </View>
        ) : null}
        <Line label="Fee">{feeLabel(fee, asset)}</Line>
        <Line label="Total">{coins(total, asset)}</Line>
        <Line
          label="Network"
          leading={<Image source={CHAIN_LOGOS.stellar} accessible={false} style={styles.logo} />}
        >
          Stellar
        </Line>
        <Line label="Time">{time}</Line>
        {hash === undefined || onOpen === undefined ? null : (
          <View style={styles.row}>
            <Text color={theme.muted} style={styles.text}>
              Transaction ID
            </Text>
            <View style={styles.end}>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`Transaction ${shortAddress(hash)}`}
                accessibilityHint="Opens Stellar Expert"
                hitSlop={10}
                onPress={onOpen}
                style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }]}
              >
                <Text weight={500} color={theme.icon} style={styles.text}>
                  {shortAddress(hash)}
                </Text>
                <Icon d={ICONS.out} size={15} />
              </Pressable>
              <Copy text={hash} what="transaction ID" />
            </View>
          </View>
        )}
      </View>

      <SavePerson place={{ kind: 'wallet', to: saveAs ?? address }} />

      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button kind="secondary" label="Share" onPress={share} />
        </View>
        <View style={styles.button}>
          <Button label="Done" onPress={onDone} />
        </View>
      </View>
    </View>
  )
}

function Line({
  label,
  leading,
  children,
}: {
  label: string
  leading?: ReactNode
  children: string
}) {
  const theme = useTheme()
  return (
    <View style={styles.row}>
      <Text color={theme.muted} style={styles.text}>
        {label}
      </Text>
      <View style={styles.end}>
        {leading}
        <Text weight={500} style={[styles.text, styles.shrink, styles.value]}>
          {children}
        </Text>
      </View>
    </View>
  )
}

function Copy({ text, what }: { text: string; what: string }) {
  const theme = useTheme()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? 'Copied' : `Copy the ${what}`}
      hitSlop={14}
      onPress={() =>
        void setStringAsync(text).then(
          () => setCopied(true),
          () => undefined
        )
      }
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
    >
      <Icon d={copied ? ICONS.check : ICONS.copy} size={17} color={theme.icon} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  receipt: { flexGrow: 1, gap: 18 },
  head: { alignItems: 'center' },
  label: { fontSize: 14, lineHeight: 20 },
  amount: {
    fontSize: 40,
    lineHeight: 50,
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  worth: { fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] },
  rows: { flexGrow: 1, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    minHeight: 42,
    paddingVertical: 6,
  },
  end: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  text: { fontSize: 15, lineHeight: 21 },
  shrink: { flexShrink: 1 },
  value: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  logo: { width: 20, height: 20, borderRadius: 10 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  full: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 6,
  },
  address: { flex: 1, fontSize: 13, lineHeight: 20 },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { flex: 1 },
})
