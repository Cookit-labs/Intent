import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context'

import { restingInset } from './resting-inset'

/** For pages with something to type in. */
export function useBottomInset(): number {
  return restingInset(useSafeAreaInsets().bottom, initialWindowMetrics?.insets.bottom)
}
