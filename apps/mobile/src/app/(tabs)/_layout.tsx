import { Tabs } from 'expo-router/js-tabs'

import { useTheme } from '../../theme'
import { BACKDROP } from '../../ui/Backdrop'
import { Icon, ICONS } from '../../ui/Icon'

/** Where the tabs open. Without it the router picks one by file, not by the order below. */
export const unstable_settings = { anchor: 'home' }

const TABS = [
  { name: 'home', title: 'Home', d: ICONS.home, on: ICONS.homeOn },
  { name: 'pay', title: 'Pay', d: ICONS.pay, on: ICONS.payOn },
  { name: 'chat', title: 'Chat', d: ICONS.chat, on: ICONS.chatOn },
  { name: 'browser', title: 'Browser', d: ICONS.browser, on: ICONS.browserOn },
  { name: 'activity', title: 'Activity', d: ICONS.activity, on: ICONS.activityOn },
]

export default function TabLayout() {
  const theme = useTheme()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: theme.background, borderTopColor: theme.border },
        tabBarActiveTintColor: theme.text,
        tabBarInactiveTintColor: theme.muted,
        tabBarLabelStyle: { fontFamily: 'Inter_500Medium', fontSize: 11 },
        tabBarHideOnKeyboard: true,
      }}
    >
      {TABS.map(({ name, title, d, on }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            sceneStyle: { backgroundColor: name === 'home' ? BACKDROP : theme.background },
            tabBarIcon: ({ color, focused }) => (
              <Icon d={focused ? on : d} size={25} color={String(color)} />
            ),
          }}
        />
      ))}
    </Tabs>
  )
}
