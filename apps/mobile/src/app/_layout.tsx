// One weight at a time: the package's root brings all eighteen files, about 6 MB, into the app.
import { Inter_300Light } from '@expo-google-fonts/inter/300Light'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold'
import { useFonts } from '@expo-google-fonts/inter/useFonts'
import { Stack } from 'expo-router'
import { hideAsync, preventAutoHideAsync } from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useState } from 'react'
import { View } from 'react-native'

import { Intro } from '../Intro'
import { AccountProvider, useAccount } from '../account/AccountProvider'
import { startAppearance } from '../appearance'
import { FaceUnlock } from '../preview/FaceUnlock'
import { useTheme } from '../theme'
import { BACKDROP } from '../ui/Backdrop'
import { OverlayHost } from '../ui/Overlay'

void preventAutoHideAsync()
startAppearance()

export default function Layout() {
  const theme = useTheme()
  const [loaded, error] = useFonts({
    Inter_300Light,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  })
  const [introDone, setIntroDone] = useState(false)
  const finish = useCallback(() => setIntroDone(true), [])
  const ready = loaded || error !== null

  useEffect(() => {
    if (ready) void hideAsync()
  }, [ready])

  if (!ready) return null
  return (
    <View style={{ flex: 1, backgroundColor: BACKDROP }}>
      <AccountProvider>
        <OverlayHost>
          <Screens />
        </OverlayHost>
        <FaceUnlock />
      </AccountProvider>
      {introDone ? null : <Intro theme={theme} onDone={finish} />}
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
    </View>
  )
}

/** Dark behind the sign-in and Home, so going from one to the other doesn't flash white. */
const DARK = { contentStyle: { backgroundColor: BACKDROP } }

function Screens() {
  const theme = useTheme()
  const signedIn = useAccount().session !== undefined
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }}
    >
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="index" options={DARK} />
        <Stack.Screen name="create" options={DARK} />
        <Stack.Screen name="lost-phone" options={DARK} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={DARK} />
        <Stack.Screen name="recovery" options={DARK} />
        <Stack.Screen name="recovery-email" options={DARK} />
        <Stack.Screen name="recovering" options={DARK} />
        <Stack.Screen name="receive" />
        <Stack.Screen name="account" />
        <Stack.Screen name="delete-account" options={DARK} />
        <Stack.Screen name="people" />
        <Stack.Screen name="send" />
        <Stack.Screen name="swap" />
        <Stack.Screen name="sweep" options={DARK} />
        <Stack.Screen name="off-ramp" />
        <Stack.Screen name="bills" />
        <Stack.Screen name="airtime" />
      </Stack.Protected>
    </Stack>
  )
}
