import type { Assertion, Registration } from './types'

const HOUR_MS = 60 * 60 * 1000
const MINUTE_MS = 60 * 1000

/** How long a new phone waits, so the person can stop one that isn't theirs. */
export const RECOVERY_WAIT_MS = 48 * HOUR_MS

/** A code that was emailed, and which sending of it. */
export interface EmailProof {
  codeId: string
  code: string
}

/** What a lost phone is replaced with, next to the main passkey. */
export type RecoveryProof = EmailProof | { deviceId: string }

/** A change to the account's keys, as `/accounts/build` takes it. */
export type KeyChange =
  | { action: 'add_signer'; role: 'recovery'; credential: Registration }
  | { action: 'add_signer'; role: 'recovery'; email: EmailProof }
  | { action: 'start_recovery'; replaces: 'phone'; email: EmailProof }
  | { action: 'start_recovery'; replaces: 'phone'; credential: Assertion }
  | { action: 'cancel_recovery' | 'finish_recovery' }

/** Only catches slips. The code that arrives is the real check. */
export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim())

/** What is left of the wait, rounded up, or `undefined` once it is over. */
export function waitLeft(readyAt: number, now: number): string | undefined {
  const ms = readyAt - now
  if (ms <= 0) return undefined
  const [count, unit] =
    ms >= HOUR_MS ? [Math.ceil(ms / HOUR_MS), 'hour'] : [Math.ceil(ms / MINUTE_MS), 'minute']
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}
