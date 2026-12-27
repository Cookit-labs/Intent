import { isFunded, needsRecovery } from './flow'
import type { Session } from './types'

/** What home has to say, by how far the account has got. */
export type HomeState =
  /** Nothing has been read yet, and nothing is known from before. */
  | 'unknown'
  | 'empty'
  /** Holds money, and only one device can open it. */
  | 'unprotected'
  | 'active'

export function homeState(session: Session | undefined): HomeState {
  if (session?.balanceUsd === undefined) return 'unknown'
  if (!isFunded(session.balanceUsd)) return 'empty'
  return needsRecovery(session) ? 'unprotected' : 'active'
}
