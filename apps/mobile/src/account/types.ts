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
  recoveryAdded?: boolean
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
  /** How many recovery passkeys the account has. */
  recoveryDevices?: number
}
