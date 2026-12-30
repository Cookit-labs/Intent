export const DEFAULT_NAME = 'My wallet'
export const MAX_NAME = 20

/** What gets saved for what was typed. Nothing typed goes back to the default. */
export const cleanName = (typed: string, max = MAX_NAME): string =>
  [...typed.replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim()

/** Kept for each account, so signing in to another one doesn't bring this name along. */
export const nameKey = (address: string | undefined): string =>
  `wallet-name.${(address ?? '').replace(/[^\w.-]/g, '_')}`
