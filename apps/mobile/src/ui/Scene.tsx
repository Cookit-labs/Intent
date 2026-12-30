import { StatusBar } from 'expo-status-bar'
import { useState, type ReactNode } from 'react'
import { Image, ScrollView, StyleSheet, View, type ImageSourcePropType } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import { Text } from './Text'

export const NIGHT = '#060709'
/** How far above the words the shade starts. */
const EDGE = 120

/** One full-screen picture with a few words and the buttons at the bottom. Dark in both themes. */
export function Scene({
  picture,
  light,
  bold,
  body,
  corner,
  children,
}: {
  picture: ImageSourcePropType
  light: string
  bold: string
  body?: string
  corner?: ReactNode
  children: ReactNode
}) {
  const insets = useSafeAreaInsets()
  const [height, setHeight] = useState(0)
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Image source={picture} resizeMode="cover" accessible={false} style={styles.picture} />
      <View style={[styles.floor, { height }]} />
      <Svg style={[styles.edge, { bottom: height }]} width="100%" height={EDGE}>
        <Defs>
          <LinearGradient id="edge" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={NIGHT} stopOpacity={0} />
            <Stop offset="1" stopColor={NIGHT} stopOpacity={0.92} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#edge)" />
      </Svg>
      <ScrollView contentContainerStyle={styles.scroll} bounces={false}>
        <View
          onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
          style={[styles.copy, { paddingBottom: insets.bottom + 24 }]}
        >
          <Text accessibilityRole="header" weight={300} color="#ffffff" style={styles.title}>
            {light}
            {light.endsWith('\n') ? '' : ' '}
            <Text weight={700} color="#ffffff">
              {bold}
            </Text>
          </Text>
          {body === undefined ? null : (
            <Text color="#c3c4ca" style={styles.body}>
              {body}
            </Text>
          )}
          <View style={styles.buttons}>{children}</View>
        </View>
      </ScrollView>
      <View style={[styles.corner, { top: insets.top + 12 }]}>{corner}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT },
  picture: { position: 'absolute', width: '100%', height: '100%' },
  floor: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: NIGHT,
    opacity: 0.92,
  },
  edge: { position: 'absolute' },
  scroll: { flexGrow: 1, justifyContent: 'flex-end' },
  copy: { paddingHorizontal: 24, gap: 10 },
  title: { fontSize: 38, lineHeight: 43, letterSpacing: -1.2 },
  body: { fontSize: 16, lineHeight: 24 },
  buttons: { gap: 10, marginTop: 18 },
  corner: { position: 'absolute', left: 24, right: 24 },
})
