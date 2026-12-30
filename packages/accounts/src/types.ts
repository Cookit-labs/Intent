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

/** A call to another contract that may take one asset from the account. */
export interface ContractCall {
  contract: string
  fn: string
  /** Only the chain's adapter reads them. */
  args: string[]
  /** The most it may take. An approval that would let it take anything else is never built. */
  spends: { asset: string; units: bigint }
}

/** Money that reached or left an account. */
export interface AccountTransfer {
  id: string
  direction: 'in' | 'out'
  asset: string
  units: bigint
  /** Who sent it, or who got it. */
  other: string
  hash: string
  at: Date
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
  buildCall(address: string, call: ContractCall, payer: string): Promise<Unsigned>
  /**
   * What moved after `from`, and where to go on from next time. Networks forget: anything older than
   * about a week is gone, so what this returns has to be kept.
   */
  transfers(
    address: string,
    assets: string[],
    from: number | Date
  ): Promise<{ transfers: AccountTransfer[]; next: number }>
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
