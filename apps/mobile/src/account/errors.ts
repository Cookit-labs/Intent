/** Everything that can go wrong, by what the person can do about it. */
export type ProblemKind =
  | 'cancelled'
  | 'offline'
  | 'no-screen-lock'
  | 'backend-down'
  | 'no-passkey'
  | 'no-account'
  | 'no-provider'
  | 'same-device'
  | 'unsupported'
  | 'wrong-code'
  | 'rejected'
  | 'signed-out'
  | 'refused'
  | 'unsure'
  | 'unknown'

/** One plain sentence or two each, shown as they are next to a "Try again" button. */
export const PROBLEM_TEXT: Record<ProblemKind, string> = {
  cancelled: 'The passkey prompt was closed before it finished.',
  offline: "We can't reach Intent. Check your internet connection.",
  'no-screen-lock':
    "Your phone has no screen lock. Turn on a passcode, fingerprint or face unlock in your phone's settings first.",
  'backend-down': 'Intent is not responding right now. Please try again in a minute.',
  'no-passkey':
    "We couldn't find an Intent passkey on this phone. Check that you're signed in to the same iCloud or Google account as before.",
  'no-account': "That passkey isn't linked to an Intent account.",
  'no-provider':
    'Your phone has nowhere to save a passkey. Sign in to your iCloud or Google account first.',
  'same-device': 'That device already has your passkey. Choose a different one.',
  unsupported: 'This phone is too old for passkeys. Intent needs iOS 16 or Android 9, or newer.',
  rejected: "We couldn't confirm your passkey. Please try again.",
  'wrong-code': "That code isn't right, or it ran out. Check it, or ask for a new one.",
  'signed-out': 'You were signed out. Please sign in again.',
  // Replaced by the backend's own reason, when it gives one.
  refused: "Intent couldn't do that. Nothing was sent.",
  unsure:
    "We lost the connection before hearing back, so this may have gone through. Try again to check. It won't be sent twice.",
  unknown: 'Something went wrong. Please try again.',
}

export class Problem extends Error {
  readonly kind: ProblemKind

  constructor(kind: ProblemKind, options?: { cause?: unknown; message?: string }) {
    super(options?.message ?? PROBLEM_TEXT[kind], options)
    this.name = 'Problem'
    this.kind = kind
  }
}

export function toProblem(error: unknown): Problem {
  return error instanceof Problem ? error : new Problem('unknown', { cause: error })
}

/** `react-native-passkey` throws plain `{ error, message }` objects, not `Error`s. */
const PASSKEY_CODES: Record<string, ProblemKind> = {
  UserCancelled: 'cancelled',
  Aborted: 'cancelled',
  Interrupted: 'cancelled',
  TimedOut: 'cancelled',
  NoCredentials: 'no-passkey',
  NoCreateOption: 'no-provider',
  CredentialAlreadyExists: 'same-device',
  NotSupported: 'unsupported',
}

export function passkeyProblem(error: unknown): Problem {
  const code =
    typeof error === 'object' && error !== null && 'error' in error ? String(error.error) : ''
  return new Problem(PASSKEY_CODES[code] ?? 'unknown', { cause: error })
}
