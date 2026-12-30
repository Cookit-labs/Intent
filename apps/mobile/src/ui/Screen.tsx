import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Mark } from '../Mark'
import { useTheme } from '../theme'

import { Icon, ICONS } from './Icon'
import { useBottomInset } from './useBottomInset'

interface Props {
  children: ReactNode
  footer?: ReactNode
  /** Shows a back button in place of the logo. */
  back?: boolean
  /** Sits above the tab bar, which already keeps clear of the bottom edge. */
  tab?: boolean
}

/** The logo, the content, and the buttons at the bottom. Scrolls when large text needs the room. */
export function Screen({ children, footer, back = false, tab = false }: Props) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const bottom = useBottomInset()
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        // The iOS number pad has no key that closes it.
        keyboardDismissMode="on-drag"
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={[
          styles.content,
          back || tab ? styles.top : styles.spread,
          { paddingTop: insets.top + 24, paddingBottom: (tab ? 0 : bottom) + 24 },
        ]}
      >
        {back ? <BackButton /> : <Mark size={44} color={theme.mark} />}
        <View style={[styles.middle, back || tab ? styles.grow : null]}>{children}</View>
        {footer === undefined ? null : <View style={styles.footer}>{footer}</View>}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function BackButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={12}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
      style={styles.back}
    >
      <Icon d={ICONS.back} size={26} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: 24, paddingHorizontal: 28 },
  spread: { justifyContent: 'space-between' },
  top: { justifyContent: 'flex-start' },
  middle: { gap: 16 },
  grow: { flexGrow: 1 },
  footer: { gap: 12 },
  back: { alignSelf: 'flex-start', height: 44, justifyContent: 'center' },
})
