import { Tabs } from 'expo-router/js-tabs'

import { useTheme } from '../../theme'
import { Icon, ICONS } from '../../ui/Icon'

/** Where the tabs open. Without it the router picks one by file, not by the order below. */
export const unstable_settings = { anchor: 'home' }

const TABS = [
  { name: 'home', title: 'Home', d: ICONS.home },
  { name: 'pay', title: 'Pay', d: ICONS.pay },
  { name: 'chat', title: 'Chat', d: ICONS.chat },
  { name: 'activity', title: 'Activity', d: ICONS.activity },
]

export default function TabLayout() {
  const theme = useTheme()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: theme.background },
        tabBarStyle: { backgroundColor: theme.background, borderTopColor: theme.border },
        tabBarActiveTintColor: theme.icon,
        tabBarInactiveTintColor: theme.muted,
        tabBarLabelStyle: { fontFamily: 'Inter_500Medium', fontSize: 11 },
        tabBarHideOnKeyboard: true,
      }}
    >
      {TABS.map(({ name, title, d }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ color }) => <Icon d={d} size={24} color={String(color)} />,
          }}
        />
      ))}
    </Tabs>
  )
}
