import type { SignedAssertion } from './webauthn'

/** A call the account's keys have to approve. */
export interface Unsigned {
  /** What the passkey signs, as base64url. */
  payload: string
  /** What the adapter needs to finish the call. Kept by the server, never by the app. */
  state: string
}

export interface Transfer {
  /** The chain's own id for the asset. */
  asset: string
  /** In the asset's smallest unit. */
  units: bigint
  to: string
}

export interface AssetLimit {
  dailyUnits: bigint
  /** What has been spent of it and still counts. */
  spentUnits: bigint
  perPaymentUnits: bigint
}

/**
 * One blockchain's smart accounts. Nothing chain-specific is in here: transactions and state are
 * strings that only the adapter that made them can read.
 */
export interface ChainAccountAdapter {
  readonly chain: string
  /** The account a passkey opens, known before it exists. `publicKey` is an uncompressed P-256 point. */
  predictAddress(publicKey: Uint8Array): string
  isDeployed(address: string): Promise<boolean>
  balance(address: string, asset: string): Promise<bigint>
  /** Undefined when the account has no limit for the asset, which means it can't be spent. */
  limit(address: string, asset: string): Promise<AssetLimit | undefined>
  /** A transaction that opens the account, for `payer` to sign and pay for. */
  buildDeploy(publicKey: Uint8Array, payer: string): Promise<string>
  buildTransfer(address: string, transfer: Transfer, payer: string): Promise<Unsigned>
  /** The approved call as a transaction for `payer` to sign and pay for. */
  complete(state: string, assertion: SignedAssertion, payer: string): Promise<string>
}

export type AccountProblem =
  | 'daily_limit'
  | 'payment_limit'
  | 'no_limit'
  | 'needs_two_keys'
  | 'approval_expired'
  | 'refused'

export class AccountError extends Error {
  readonly problem: AccountProblem

  constructor(problem: AccountProblem, options?: { cause?: unknown }) {
    super(problem, options)
    this.name = 'AccountError'
    this.problem = problem
  }
}
