import { useColorScheme } from 'react-native'

// One indigo only (hue 237), the same brand colour as the web app. The page is black in dark mode
// and white in light mode; indigo is kept for what you can press or act on: buttons, icons, links.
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
  /** Chat bubbles, the same as the web app's: the person's in a tint of the brand, Intent's plain. */
  bubbleMe: string
  onBubbleMe: string
  bubbleAgent: string
  onBubbleAgent: string
  bubbleBorder: string
}

const dark: Theme = {
  dark: true,
  background: '#0b0b0f',
  surface: '#16161c',
  border: '#26262e',
  text: '#f4f4f6',
  muted: '#9a9aa6',
  accent: BRAND,
  onAccent: '#ffffff',
  // The brand's light tint, hue 237, so icons stay readable on black.
  icon: '#c9cbf5',
  mark: '#ffffff',
  bubbleMe: '#bcbfe6',
  onBubbleMe: '#1f2151',
  bubbleAgent: '#303264',
  onBubbleAgent: '#f0f1f9',
  bubbleBorder: '#42447b',
}

const light: Theme = {
  dark: false,
  background: '#ffffff',
  surface: '#f5f5f7',
  border: '#e6e6ea',
  text: '#0b0b0f',
  muted: '#6b6c78',
  accent: BRAND,
  onAccent: '#ffffff',
  icon: BRAND,
  mark: '#0b0b0f',
  bubbleMe: '#dedff2',
  onBubbleMe: '#2a2e6f',
  bubbleAgent: '#ffffff',
  onBubbleAgent: '#0b0b0f',
  bubbleBorder: '#e4e5f1',
}

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light
}
