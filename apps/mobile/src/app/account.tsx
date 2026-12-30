import { setStringAsync } from 'expo-clipboard'
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import {
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  View,
  type ImageSourcePropType,
} from 'react-native'

import phone from '../../assets/account/phone.webp'
import spare from '../../assets/account/spare.webp'
import { Mark } from '../Mark'
import { useAccount } from '../account/AccountProvider'
import { LOOKS, useLook } from '../appearance'
import { shortAddress } from '../money/recipient'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { Chains } from '../ui/Chains'
import { Icon, ICONS } from '../ui/Icon'
import { Row } from '../ui/Row'
import { Section } from '../ui/Section'
import { Stage } from '../ui/Stage'
import { Text } from '../ui/Text'
import { WalletName } from '../ui/WalletName'
import { useFlag } from '../useFlag'
import { useOpenChains } from '../useOpenChains'

const HELP_URL = 'https://app.runintent.xyz'
const COPIED_MS = 2000

export default function Account() {
  const theme = useTheme()
  const { session, signOut } = useAccount()
  const { open } = useOpenChains()
  const [hidden, setHidden] = useFlag('balance-hidden')
  const [soundsOff, setSoundsOff] = useFlag('sounds-off')
  const [look, setLook] = useLook()
  const [copied, setCopied] = useState(false)
  const address = session?.address
  const protectedToo = session?.recoveryAdded === true
  const keys = session?.recoveryKeys ?? []

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Stage
      title="Account"
      top={
        <View style={styles.who}>
          <View style={styles.badge}>
            <Mark size={44} color="#ffffff" />
          </View>
          <WalletName big />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copied ? 'Copied' : 'Copy your Stellar address'}
            disabled={address === undefined}
            onPress={() => {
              if (address !== undefined) void setStringAsync(address).then(() => setCopied(true))
            }}
            style={({ pressed }) => [styles.address, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text weight={500} color="#d9dae2" style={styles.addressText}>
              {copied
                ? 'Copied'
                : address === undefined
                  ? 'Your address is on its way'
                  : shortAddress(address)}
            </Text>
            {address === undefined ? null : <Icon d={ICONS.copy} size={17} color="#d9dae2" />}
          </Pressable>
        </View>
      }
      footer={<Button kind="secondary" label="Sign out" onPress={() => void signOut()} />}
    >
      <View style={styles.sections}>
        <Section title="Your keys">
          <View style={styles.keys}>
            <Key picture={phone} title="This phone" detail="Your passkey" />
            <Key
              picture={spare}
              title="Recovery"
              detail={
                keys.length > 1
                  ? `${keys.length} ways back in`
                  : (keys[0]?.label ?? (protectedToo ? 'Added' : 'Not added yet'))
              }
              warn={!protectedToo}
              onPress={() => router.push('/recovery')}
            />
          </View>
        </Section>

        <Section title="Your addresses">
          <Card>
            <View style={styles.chains}>
              <Chains
                open={open}
                onChange={(chain) => router.push({ pathname: '/receive', params: { chain } })}
              />
            </View>
          </Card>
        </Section>

        <Section title="Preferences">
          <Card>
            <View style={styles.setting}>
              <Text weight={500} style={styles.settingText}>
                Hide balance
              </Text>
              <Switch
                accessibilityLabel="Hide balance"
                value={hidden === true}
                onValueChange={setHidden}
                trackColor={{ false: theme.border, true: theme.accent }}
                thumbColor="#ffffff"
                ios_backgroundColor={theme.border}
              />
            </View>
            <View style={styles.setting}>
              <Text weight={500} style={styles.settingText}>
                Sounds
              </Text>
              <Switch
                accessibilityLabel="Sounds"
                value={soundsOff !== true}
                onValueChange={(on) => setSoundsOff(!on)}
                trackColor={{ false: theme.border, true: theme.accent }}
                thumbColor="#ffffff"
                ios_backgroundColor={theme.border}
              />
            </View>
            <View style={styles.setting}>
              <Text weight={500} style={styles.settingText}>
                Appearance
              </Text>
              <View style={[styles.looks, { backgroundColor: theme.border }]}>
                {LOOKS.map(({ id, label }) => (
                  <Pressable
                    key={id}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{ checked: id === look }}
                    hitSlop={{ top: 8, bottom: 8 }}
                    onPress={() => setLook(id)}
                    style={[styles.look, id === look && { backgroundColor: theme.surface }]}
                  >
                    <Text
                      weight={id === look ? 600 : 500}
                      color={id === look ? theme.text : theme.muted}
                      maxFontSizeMultiplier={1.2}
                      style={styles.lookText}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </Card>
        </Section>

        <Section title="More">
          <Card>
            <Row
              icon={ICONS.person}
              title="Saved people"
              detail="Their addresses and bank accounts"
              onPress={() => router.push('/people')}
            />
            <Row
              icon={ICONS.activity}
              title="Activity"
              detail="Deposits, sends, swaps and off-ramps"
              onPress={() => router.push('/activity')}
            />
            <Row
              icon={ICONS.help}
              title="Get help"
              detail="Opens the web app"
              onPress={() => void Linking.openURL(HELP_URL)}
            />
            <Row
              icon={ICONS.trash}
              title="Delete account"
              onPress={() => router.push('/delete-account')}
            />
          </Card>
        </Section>
        <Text color={theme.muted} style={styles.version}>
          {`Intent ${Constants.expoConfig?.version ?? ''}`}
        </Text>
      </View>
    </Stage>
  )
}

/** Something that can open the account, as a picture. */
function Key({
  picture,
  title,
  detail,
  warn = false,
  onPress,
}: {
  picture: ImageSourcePropType
  title: string
  detail: string
  warn?: boolean
  onPress?: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole={onPress === undefined ? 'none' : 'button'}
      accessibilityLabel={`${title}. ${detail}`}
      disabled={onPress === undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.key,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Image source={picture} resizeMode="cover" accessible={false} style={styles.picture} />
      <View style={styles.keyText}>
        <Text weight={600} style={styles.keyTitle}>
          {title}
        </Text>
        <Text color={warn ? theme.warn : theme.muted} style={styles.keyDetail}>
          {detail}
        </Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  who: { alignItems: 'center', gap: 8, paddingTop: 18 },
  badge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  address: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  addressText: { fontSize: 15, lineHeight: 21 },
  sections: { gap: 12, marginTop: -12 },
  keys: { flexDirection: 'row', gap: 10 },
  key: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22, overflow: 'hidden' },
  picture: { width: '100%', height: 118 },
  keyText: { paddingHorizontal: 14, paddingVertical: 12, gap: 1 },
  keyTitle: { fontSize: 15, lineHeight: 21 },
  keyDetail: { fontSize: 13, lineHeight: 18 },
  chains: { paddingHorizontal: 4, paddingVertical: 8 },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  settingText: { flex: 1, fontSize: 16, lineHeight: 22 },
  looks: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  look: { minHeight: 32, justifyContent: 'center', borderRadius: 9, paddingHorizontal: 12 },
  lookText: { fontSize: 13, lineHeight: 18 },
  version: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
})
