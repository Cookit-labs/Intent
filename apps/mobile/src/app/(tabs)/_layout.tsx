import { Tabs } from 'expo-router/js-tabs'
import { PlatformPressable } from 'expo-router/react-navigation'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useTheme } from '../../theme'
import { BACKDROP } from '../../ui/Backdrop'
import { Icon, ICONS } from '../../ui/Icon'
import { TabDrop } from '../../ui/TabDrop'

/** Where the tabs open. Without it the router picks one by file, not by the order below. */
export const unstable_settings = { anchor: 'home' }

const TABS = [
  { name: 'home', title: 'Home', d: ICONS.home, on: ICONS.homeOn },
  { name: 'pay', title: 'Pay', d: ICONS.pay, on: ICONS.payOn },
  { name: 'chat', title: 'Chat', d: ICONS.chat, on: ICONS.chatOn },
  { name: 'browser', title: 'Browser', d: ICONS.browser, on: ICONS.browserOn },
  { name: 'activity', title: 'Activity', d: ICONS.activity, on: ICONS.activityOn },
]

/** Without the space the phone keeps at the bottom. Tall enough for the drop around a tab. */
const BAR = 64

export default function TabLayout() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          height: BAR + insets.bottom,
          backgroundColor: theme.background,
          borderTopColor: theme.border,
        },
        tabBarActiveTintColor: theme.text,
        tabBarInactiveTintColor: theme.muted,
        // Android's grey circle under the finger would cover the glass as it moves.
        tabBarButton: (props) => <PlatformPressable {...props} pressColor="transparent" />,
        tabBarItemStyle: { paddingTop: 4 },
        tabBarLabelStyle: { fontFamily: 'Inter_500Medium', fontSize: 11 },
        tabBarHideOnKeyboard: true,
      }}
    >
      {TABS.map(({ name, title, d, on }, index) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            // Only the open tab's background is drawn, so the drop learns where to go from it.
            tabBarBackground: () => <TabDrop index={index} count={TABS.length} height={BAR} />,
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
