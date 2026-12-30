import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import {
  BackHandler,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'

import { destination, isAllowed, siteOf } from '../../browser/address'
import { APPS } from '../../browser/apps'
import { useTheme } from '../../theme'
import { Button } from '../../ui/Button'
import { Icon, ICONS } from '../../ui/Icon'
import { Text } from '../../ui/Text'

/** Popular apps to open at once, and a box for any other address. */
export default function Browser() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const web = useRef<WebView<object>>(null)
  /** The page asked for. Counted, so asking for the same one again opens it again. */
  const [visit, setVisit] = useState<{ url: string; n: number }>()
  const [page, setPage] = useState({ url: '', canGoBack: false })
  const [progress, setProgress] = useState(1)

  const open = (url: string) => {
    Keyboard.dismiss()
    setPage({ url, canGoBack: false })
    setProgress(0)
    setVisit((last) => ({ url, n: (last?.n ?? 0) + 1 }))
  }
  const close = () => setVisit(undefined)
  const { canGoBack } = page
  const back = useCallback(() => {
    if (canGoBack) web.current?.goBack()
    else setVisit(undefined)
  }, [canGoBack])

  const browsing = visit !== undefined
  useFocusEffect(
    useCallback(() => {
      if (!browsing) return
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        back()
        return true
      })
      return () => listener.remove()
    }, [browsing, back])
  )

  if (visit === undefined) {
    return (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.start, { paddingTop: insets.top + 24 }]}
      >
        <Text accessibilityRole="header" weight={600} style={styles.title}>
          Browser
        </Text>
        <Address url="" onOpen={open} />
        <Text accessibilityRole="header" weight={600} style={styles.heading}>
          Popular apps
        </Text>
        <View style={styles.grid}>
          {APPS.map(({ name, does, url, logo }) => (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={`${name}. ${does}`}
              onPress={() => open(url)}
              style={({ pressed }) => [styles.app, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Image
                source={logo}
                accessible={false}
                style={[styles.logo, { borderColor: theme.border }]}
              />
              <View style={styles.words}>
                <Text weight={600} numberOfLines={1} style={styles.name}>
                  {name}
                </Text>
                <Text color={theme.muted} style={styles.does}>
                  {does}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
        <Text color={theme.muted} style={styles.note}>
          You can look around for now. Paying in these apps with your Intent wallet comes later.
        </Text>
      </ScrollView>
    )
  }

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={styles.bar}>
        <Tool label="Back" d={ICONS.back} onPress={back} />
        <Address key={page.url} small url={page.url} onOpen={open} />
        <Tool label="Reload" d={ICONS.reload} onPress={() => web.current?.reload()} />
        <Tool label="Close" d={ICONS.close} onPress={close} />
      </View>
      <View style={[styles.track, { backgroundColor: theme.border }]}>
        {progress < 1 ? (
          <View
            style={[
              styles.progress,
              { width: `${Math.max(8, progress * 100)}%`, backgroundColor: theme.line },
            ]}
          />
        ) : null}
      </View>
      <WebView<object>
        key={visit.n}
        ref={web}
        source={{ uri: visit.url }}
        style={{ backgroundColor: theme.background }}
        // Anything not on this list is handed to other apps on the phone, so all of it is checked below.
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={({ url }) => isAllowed(url)}
        // A link to a new window opens here instead, where its address can be seen.
        setSupportMultipleWindows={false}
        mixedContentMode="never"
        allowsBackForwardNavigationGestures
        allowsInlineMediaPlayback
        onLoadProgress={({ nativeEvent }) => setProgress(nativeEvent.progress)}
        onLoadEnd={() => setProgress(1)}
        onNavigationStateChange={(next) => setPage({ url: next.url, canGoBack: next.canGoBack })}
        renderError={() => (
          <View style={[styles.failed, { backgroundColor: theme.background }]}>
            <Text weight={600} style={styles.heading}>
              This page didn't open.
            </Text>
            <Text color={theme.muted} style={styles.note}>
              Check the address and your connection.
            </Text>
            <Button label="Try again" onPress={() => web.current?.reload()} />
          </View>
        )}
      />
    </View>
  )
}

/** Shows which site this is, and takes another address. */
function Address({
  url,
  small = false,
  onOpen,
}: {
  url: string
  small?: boolean
  onOpen: (url: string) => void
}) {
  const theme = useTheme()
  const [typed, setTyped] = useState<string>()
  return (
    <View
      style={[
        styles.address,
        small ? styles.addressSmall : null,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <Icon d={url === '' ? ICONS.search : ICONS.lock} size={small ? 15 : 20} color={theme.muted} />
      <TextInput
        accessibilityLabel="Search or enter a web address"
        placeholder="Search or enter a web address"
        placeholderTextColor={theme.muted}
        selectionColor={theme.accent}
        value={typed ?? (url === '' ? '' : siteOf(url))}
        onFocus={() => setTyped(url)}
        onBlur={() => setTyped((now) => (url === '' ? now : undefined))}
        onChangeText={setTyped}
        onSubmitEditing={() => {
          const next = destination(typed ?? '')
          if (next !== undefined) onOpen(next)
        }}
        selectTextOnFocus
        autoCapitalize="none"
        autoCorrect={false}
        inputMode="url"
        returnKeyType="go"
        style={[styles.input, { color: theme.text, fontSize: small ? 15 : 16 }]}
      />
    </View>
  )
}

function Tool({ label, d, onPress }: { label: string; d: string; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.tool, { opacity: pressed ? 0.5 : 1 }]}
    >
      <Icon d={d} size={20} color={theme.text} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  start: { paddingHorizontal: 18, paddingBottom: 32, gap: 18 },
  title: { fontSize: 32, lineHeight: 40, letterSpacing: -0.9 },
  heading: { fontSize: 19, lineHeight: 26, letterSpacing: -0.3, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 22 },
  app: { width: '33.33%', alignItems: 'center', gap: 9 },
  logo: { width: 68, height: 68, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  words: { alignItems: 'center' },
  name: { fontSize: 14, lineHeight: 19 },
  does: { fontSize: 12, lineHeight: 17 },
  note: { fontSize: 13, lineHeight: 19 },
  address: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
  },
  addressSmall: { flex: 1, gap: 7, minHeight: 42, borderRadius: 14, paddingHorizontal: 12 },
  input: { flex: 1, paddingVertical: 8, fontFamily: 'Inter_500Medium' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 2, padding: 8 },
  tool: { width: 40, height: 42, alignItems: 'center', justifyContent: 'center' },
  track: { height: 2 },
  progress: { height: 2 },
  failed: { ...StyleSheet.absoluteFill, padding: 28, gap: 12, justifyContent: 'center' },
})
