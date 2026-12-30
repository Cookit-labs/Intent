import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useTheme } from '../theme'
import { useReducedMotion } from '../useReducedMotion'

import { Text } from './Text'

/** Pulled down this far, or this fast, it closes. */
const FAR = 96
const FAST = 0.7

interface Props {
  title: string
  onClose: () => void
  /** Gets a way to close it first and then do something, so a choice doesn't cut it off. */
  children: (leave: (then: () => void) => void) => ReactNode
}

/** A page that rises over the screen. Pull its top down, press outside or go back to close it. */
export function Sheet({ title, onClose, children }: Props) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const still = useReducedMotion() === true
  const [shown] = useState(() => new Animated.Value(0))
  const [pulled] = useState(() => new Animated.Value(still ? 0 : height))
  const closing = useRef(false)

  useEffect(() => {
    if (closing.current) return
    const animation = Animated.parallel([
      Animated.timing(shown, { toValue: 1, duration: 220, useNativeDriver: true }),
      still
        ? Animated.timing(pulled, { toValue: 0, duration: 0, useNativeDriver: true })
        : Animated.spring(pulled, {
            toValue: 0,
            damping: 26,
            stiffness: 260,
            mass: 0.9,
            useNativeDriver: true,
          }),
    ])
    animation.start()
    return () => animation.stop()
  }, [still, shown, pulled])

  const leave = useCallback(
    (then: () => void) => {
      if (closing.current) return
      closing.current = true
      Animated.parallel([
        Animated.timing(shown, { toValue: 0, duration: 190, useNativeDriver: true }),
        Animated.timing(pulled, {
          toValue: still ? 0 : height,
          duration: 210,
          easing: Easing.bezier(0.4, 0, 1, 1),
          useNativeDriver: true,
        }),
      ]).start(() => then())
    },
    [still, height, shown, pulled]
  )

  const latest = useRef(() => leave(onClose))
  useEffect(() => {
    latest.current = () => leave(onClose)
  }, [leave, onClose])

  // Only the top is pulled, so the list under it scrolls as usual.
  const [pull] = useState(() => {
    const settle = () =>
      Animated.spring(pulled, {
        toValue: 0,
        damping: 26,
        stiffness: 300,
        useNativeDriver: true,
      }).start()
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !closing.current,
      onMoveShouldSetPanResponder: () => !closing.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_event, { dy }) => pulled.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_event, { dy, vy }) => {
        if (dy > FAR || (dy > 12 && vy > FAST)) latest.current()
        else settle()
      },
      onPanResponderTerminate: settle,
    }).panHandlers
  })

  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={() => leave(onClose)}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.shade,
          {
            opacity: Animated.multiply(
              shown,
              pulled.interpolate({
                inputRange: [0, height],
                outputRange: [1, 0.2],
                extrapolate: 'clamp',
              })
            ),
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => leave(onClose)}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <KeyboardAvoidingView
        // Android already shrinks a modal for the keyboard. Doing it twice squeezes the page.
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
        style={styles.room}
      >
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              // Room to see what it covers.
              marginTop: insets.top + 28,
              backgroundColor: theme.background,
              paddingBottom: insets.bottom + 14,
              transform: [{ translateY: pulled }],
              opacity: still ? shown : 1,
            },
          ]}
        >
          <View {...pull} style={styles.top}>
            <View style={[styles.handle, { backgroundColor: theme.muted }]} />
            <Text accessibilityRole="header" weight={600} style={styles.title}>
              {title}
            </Text>
          </View>
          {children(leave)}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  shade: { backgroundColor: 'rgba(6,7,9,0.62)' },
  room: { flex: 1, justifyContent: 'flex-end' },
  sheet: { flexShrink: 1, borderTopLeftRadius: 30, borderTopRightRadius: 30 },
  top: { alignItems: 'center', paddingTop: 10, paddingBottom: 16, paddingHorizontal: 20 },
  handle: { width: 38, height: 4, borderRadius: 2, opacity: 0.4, marginBottom: 14 },
  title: { fontSize: 18, lineHeight: 25, letterSpacing: -0.2, textAlign: 'center' },
})
