/** A WebAuthn registration, as the phone returns it. Every binary field is base64url. */
export interface Registration {
  id: string
  rawId: string
  type?: string
  response: { clientDataJSON: string; attestationObject: string }
}

/** A WebAuthn assertion, as the phone returns it. */
export interface Assertion {
  id: string
  rawId?: string
  type?: string
  response: {
    authenticatorData: string
    clientDataJSON: string
    signature: string
    userHandle?: string
  }
}

export interface Tokens {
  accessToken: string
  refreshToken: string
}

/** Something that can help the person back in, but can't pay. */
export interface RecoveryKey {
  kind: 'email' | 'device'
  /** Enough to recognise it by, such as an address with most of it hidden. */
  label: string
  /** The passkey on another device. */
  id?: string
}

/** A coin in the account. */
export interface HeldCoin {
  code: string
  amount: string
  /** What it is worth. Absent when its price isn't known. */
  usd?: string
}

/** A new phone taking the place of a lost one. */
export interface PhoneRecovery {
  /** When the wait is over, in Unix milliseconds. */
  readyAt: number
  /** Whether this is the new phone. On any other, it may be someone else's. */
  here: boolean
}

/** What stays on the phone between launches, in the keychain or keystore. */
export interface Session extends Tokens {
  /** The passkey this phone signs with. */
  credentialId: string
  /** The account's Stellar address. Absent until the backend has given it. */
  address?: string
  /** The account's address on every blockchain it is open on, as the backend listed them. */
  addresses?: Record<string, string>
  /** The last balance the backend gave, in dollars. Absent until it has given one. */
  balanceUsd?: string
  /** Every coin there is some of. Absent until the backend has said. */
  coins?: HeldCoin[]
  recoveryAdded?: boolean
  recoveryKeys?: RecoveryKey[]
  recovery?: PhoneRecovery | null
  /** When to ask about a recovery device again, in Unix milliseconds. */
  remindAt?: number
}

export interface SessionStore {
  load(): Promise<Session | undefined>
  save(session: Session): Promise<void>
  clear(): Promise<void>
}

export interface AccountSummary {
  accounts: { chain: string; address: string }[]
  balanceUsd?: string
  coins?: HeldCoin[]
  /** How many recovery passkeys the account has. */
  recoveryDevices?: number
  recoveryKeys?: RecoveryKey[]
  recovery?: PhoneRecovery | null
}
