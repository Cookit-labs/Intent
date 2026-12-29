import { useColorScheme } from 'react-native'

// One indigo only (hue 237), the same brand colour as the web app. The page is matte graphite in dark
// mode and soft stone in light mode; indigo is kept for what you can press or act on: buttons, icons, links.
const BRAND = '#3f44a7'

export interface Theme {
  dark: boolean
  background: string
  surface: string
  border: string
  text: string
  muted: string
  accent: string
  onAccent: string
  icon: string
  mark: string
  /** Something needs attention, such as an old balance. Never decoration. */
  warn: string
  /** A line on a chart. */
  line: string
  /** A price that went up, and one that went down. */
  up: string
  down: string
  /** Chat bubbles, the same as the web app's: the person's in a tint of the brand, Intent's plain. */
  bubbleMe: string
  onBubbleMe: string
  bubbleAgent: string
  onBubbleAgent: string
  bubbleBorder: string
}

export const dark: Theme = {
  dark: true,
  background: '#0f0f12',
  surface: '#17171d',
  border: '#2c2d35',
  text: '#f1f1f3',
  muted: '#a3a4ad',
  accent: BRAND,
  onAccent: '#ffffff',
  // The brand's light tint, hue 237, so icons stay readable on black.
  icon: '#c9cbf5',
  mark: '#ffffff',
  warn: '#d3b071',
  line: '#a9adee',
  up: '#7fc79b',
  down: '#e59a93',
  bubbleMe: '#bcbfe6',
  onBubbleMe: '#1f2151',
  bubbleAgent: '#303264',
  onBubbleAgent: '#f0f1f9',
  bubbleBorder: '#42447b',
}

const light: Theme = {
  dark: false,
  background: '#f6f6f2',
  surface: '#ffffff',
  border: '#ddded9',
  text: '#17181d',
  muted: '#686a73',
  accent: BRAND,
  onAccent: '#ffffff',
  icon: BRAND,
  mark: '#17181d',
  warn: '#7d5a17',
  line: BRAND,
  up: '#2b7a4b',
  down: '#b0413a',
  bubbleMe: '#dedff2',
  onBubbleMe: '#2a2e6f',
  bubbleAgent: '#ffffff',
  onBubbleAgent: '#17181d',
  bubbleBorder: '#e4e5f1',
}

/** For something to press on a piece of glass. Filled, so it needs no outline. */
export const onGlass = ({ dark }: Theme): string =>
  dark ? 'rgba(255,255,255,0.11)' : 'rgba(63,68,167,0.09)'

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light
}
