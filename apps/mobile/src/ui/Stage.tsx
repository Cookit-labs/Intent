import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useState, type ReactNode } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useTheme } from '../theme'

import { Backdrop } from './Backdrop'
import { Icon, ICONS } from './Icon'
import { NIGHT } from './Scene'
import { Text } from './Text'
import { useBottomInset } from './useBottomInset'

/** How far the page rises over the picture, as on Home. */
const OVERLAP = 28

interface Props {
  title: string
  /** On the picture. White text only. */
  top: ReactNode
  /** Sits where the picture and the page meet. */
  seam?: ReactNode
  children: ReactNode
  footer?: ReactNode
  onBack?: (() => void) | undefined
}

/** Home's look for a screen of its own: the picture on top, and a page rising over it. */
export function Stage({ title, top, seam, children, footer, onBack }: Props) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const bottom = useBottomInset()
  const [height, setHeight] = useState(0)
  const [past, setPast] = useState(false)
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/home')))
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: NIGHT }}>
      <StatusBar style={past && !theme.dark ? 'dark' : 'light'} />
      <ScrollView
        bounces={false}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) =>
          setPast(nativeEvent.contentOffset.y > height - OVERLAP - insets.top)
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <View
          onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
          style={[styles.top, { paddingTop: insets.top + 10 }]}
        >
          <Backdrop />
          <View style={styles.bar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={6}
              onPress={back}
              style={({ pressed }) => [styles.back, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Icon d={ICONS.back} size={20} color="#ffffff" />
            </Pressable>
            <Text accessibilityRole="header" weight={600} color="#ffffff" style={styles.title}>
              {title}
            </Text>
            <View style={styles.balance} />
          </View>
          {top}
        </View>
        <View
          style={[styles.page, { backgroundColor: theme.background, paddingBottom: bottom + 20 }]}
        >
          {seam === undefined ? null : <View style={styles.seam}>{seam}</View>}
          <View style={styles.body}>{children}</View>
          {footer === undefined ? null : <View style={styles.footer}>{footer}</View>}
        </View>
      </ScrollView>
      {past ? (
        <View style={[styles.scrim, { height: insets.top, backgroundColor: theme.background }]} />
      ) : null}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  top: {
    backgroundColor: NIGHT,
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingBottom: OVERLAP + 24,
  },
  bar: { flexDirection: 'row', alignItems: 'center' },
  back: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  balance: { width: 42 },
  page: {
    flexGrow: 1,
    marginTop: -OVERLAP,
    borderTopLeftRadius: OVERLAP,
    borderTopRightRadius: OVERLAP,
    paddingHorizontal: 20,
    paddingTop: 22,
    gap: 20,
  },
  seam: { position: 'absolute', top: -26, left: 0, right: 0, alignItems: 'center' },
  body: { flexGrow: 1, gap: 16 },
  footer: { gap: 12 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0 },
})
