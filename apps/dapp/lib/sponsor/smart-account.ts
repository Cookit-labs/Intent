import { activeNetwork, stellarNetwork, type StellarNetworkName } from '@intent/config'
import {
  Address,
  FeeBumpTransaction,
  Keypair,
  StrKey,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk'

import { databaseConfigured } from '../server/db'
import { getSponsorBuilds, type SponsorBuilds } from '../server/sponsor-builds'
import type { SponsorLedger } from '../server/sponsor-ledger'
import { smartAccountLimits, type BudgetRefusal } from './budget'
import { commitToBudget, returnToBudget, sponsorKey } from './sponsor'
import { takeSponsorTurn, type SponsorTurn } from './sponsor-turn'

/**
 * Fee sponsorship for smart accounts.
 *
 * A smart account is a contract, and a contract cannot be a transaction's
 * source, so the fee-bump the classic path uses has nothing to wrap. Instead
 * the sponsor is the source: the account service (Cookit-labs/Intent#204)
 * builds an `invokeHostFunction` transaction on the sponsor's account, the
 * smart account authorises its own invocation through a Soroban auth entry,
 * and the sponsor signs the envelope last. The sponsor pays the fee and the
 * resource costs; it authorises nothing.
 *
 * Because the sponsor signs as source, everything it signs it pays for, so
 * the checks here are about what it will put its name to:
 *
 * - the sponsor is the source, and the one operation is a contract call;
 * - every auth entry is the smart account's own address credentials. A
 *   source-account credential would be the sponsor authorising whatever the
 *   call asks of it — moving its XLM through the native asset contract, say —
 *   and is refused;
 * - the fee is under the Soroban cap;
 * - the account service built it: a receipt for its fingerprint is taken,
 *   once, so a transaction built anywhere else, or submitted twice, is not
 *   paid for;
 * - and the day's budget has room, judged the same way as the classic path.
 *
 * Every one of these transactions has the sponsor as its source, and a source
 * numbers its transactions. The number given at build is stale as soon as
 * anyone else's transaction lands, so it is replaced here, with one
 * transaction sent at a time. The account's signature covers its own
 * invocation and not the envelope, so nobody has to approve again.
 */

const DEFAULT_MAX_FEE_STROOPS = BigInt(10_000_000)

/** How long a receipt stands when the account service does not say. */
const DEFAULT_RECEIPT_SECONDS = 5 * 60

type Env = Record<string, string | undefined>

export type SmartAccountRefusal =
  | 'no_sponsor'
  | 'no_ledger'
  | 'invalid_account'
  | 'unreadable'
  | 'not_sponsor_source'
  | 'not_contract_call'
  | 'source_account_auth'
  | 'foreign_auth'
  | 'fee_over_cap'
  | 'not_built_here'
  | 'busy'
  | BudgetRefusal

export type SmartAccountSponsorship =
  | {
      ok: true
      xdr: string
      feeStroops: string
      /** Lets the next transaction go. Call it once this one has a definite outcome. */
      release: () => Promise<void>
    }
  | { ok: false; reason: SmartAccountRefusal }

export interface SmartAccountOptions {
  env?: Env
  network?: StellarNetworkName
  passphrase?: string
  maxFeeStroops?: bigint
  /** The receipts; the Postgres ones when absent. */
  builds?: SponsorBuilds
  /** The day's ledger; the Postgres one when absent. */
  ledger?: SponsorLedger
  /** Waits for the sponsor to be free; through Postgres and Horizon when absent. */
  takeTurn?: (sponsor: string, network: StellarNetworkName) => Promise<SponsorTurn | undefined>
  now?: Date
}

/**
 * The transaction's hash with every auth signature cleared.
 *
 * The smart account signs its auth entry after the account service has built
 * the transaction, and that signature lives inside the operation, so the
 * envelope's hash changes when it is added. Cleared, the hash is the same at
 * build and at submit, and anything else changed in between — a different
 * call, a higher fee, a later expiry — gives a fingerprint no receipt has.
 */
export function buildFingerprint(
  envelopeXdr: string,
  passphrase: string = stellarNetwork.networkPassphrase
): string {
  const parsed = TransactionBuilder.fromXDR(envelopeXdr, passphrase)
  if (parsed instanceof FeeBumpTransaction) throw new Error('a fee-bump has no build fingerprint')
  const wire = parsed.toEnvelope().toXdrObject()
  if (wire.type !== 2) throw new Error('only a v1 envelope has a build fingerprint')
  const operations = wire.v1.tx.operations.map((op) =>
    op.body.type !== 24
      ? op
      : {
          ...op,
          body: {
            ...op.body,
            invokeHostFunctionOp: {
              ...op.body.invokeHostFunctionOp,
              auth: op.body.invokeHostFunctionOp.auth.map(withoutSignature),
            },
          },
        }
  )
  const cleared = xdr.TransactionEnvelope.fromXdrObject({
    type: 2,
    v1: { tx: { ...wire.v1.tx, operations }, signatures: [] },
  })
  return Buffer.from(new Transaction(cleared, passphrase).hash()).toString('hex')
}

/** The same transaction under another sequence number, unsigned. */
export function withSequence(tx: Transaction, sequence: bigint, passphrase: string): Transaction {
  const wire = tx.toEnvelope().toXdrObject()
  if (wire.type !== 2) throw new Error('only a v1 envelope can be renumbered')
  const envelope = xdr.TransactionEnvelope.fromXdrObject({
    type: 2,
    v1: { tx: { ...wire.v1.tx, seqNum: sequence }, signatures: [] },
  })
  return new Transaction(envelope, passphrase)
}

type AuthEntryWire = ReturnType<xdr.SorobanAuthorizationEntry['toXdrObject']>

function withoutSignature(entry: AuthEntryWire): AuthEntryWire {
  const signature = xdr.ScVal.scvVoid().toXdrObject()
  const credentials = entry.credentials
  switch (credentials.type) {
    case 1:
      return {
        ...entry,
        credentials: { ...credentials, address: { ...credentials.address, signature } },
      }
    case 2:
      return {
        ...entry,
        credentials: { ...credentials, addressV2: { ...credentials.addressV2, signature } },
      }
    default:
      return entry
  }
}

/**
 * The account service's half: files a receipt for a transaction it built, so
 * the sponsor will pay for it once, until it expires.
 */
export async function recordSponsoredBuild(
  envelopeXdr: string,
  account: string,
  options: {
    network?: StellarNetworkName
    passphrase?: string
    builds?: SponsorBuilds
    now?: Date
    validForSeconds?: number
  } = {}
): Promise<void> {
  const now = options.now ?? new Date()
  const builds = options.builds ?? (await getSponsorBuilds())
  await builds.record({
    fingerprint: buildFingerprint(envelopeXdr, options.passphrase),
    account,
    network: options.network ?? activeNetwork(),
    expiresAt: new Date(
      now.getTime() + (options.validForSeconds ?? DEFAULT_RECEIPT_SECONDS) * 1000
    ),
  })
}

/** Why an auth entry is not the smart account's own, or undefined when it is. */
function authRefusal(
  entry: xdr.SorobanAuthorizationEntry,
  account: string
): 'source_account_auth' | 'foreign_auth' | undefined {
  const credentials = entry.credentials
  let signer: xdr.ScAddress
  switch (credentials.type) {
    case 'sorobanCredentialsSourceAccount':
      return 'source_account_auth'
    case 'sorobanCredentialsAddress':
      signer = credentials.address.address
      break
    case 'sorobanCredentialsAddressV2':
      signer = credentials.addressV2.address
      break
    default:
      // Delegated signatures are not something the account service builds.
      return 'foreign_auth'
  }
  return Address.fromScAddress(signer).toString() === account ? undefined : 'foreign_auth'
}

export async function sponsorSmartAccount(
  envelopeXdr: string,
  account: string,
  options: SmartAccountOptions = {}
): Promise<SmartAccountSponsorship> {
  const env = options.env ?? process.env
  const passphrase = options.passphrase ?? stellarNetwork.networkPassphrase

  const key = sponsorKey(env)
  if (key === undefined) return { ok: false, reason: 'no_sponsor' }
  let sponsor: Keypair
  try {
    sponsor = Keypair.fromSecret(key)
  } catch {
    return { ok: false, reason: 'no_sponsor' }
  }

  if ((options.builds === undefined || options.ledger === undefined) && !databaseConfigured(env)) {
    return { ok: false, reason: 'no_ledger' }
  }

  if (!StrKey.isValidContract(account)) return { ok: false, reason: 'invalid_account' }

  let tx: Transaction
  try {
    const parsed = TransactionBuilder.fromXDR(envelopeXdr, passphrase)
    if (parsed instanceof FeeBumpTransaction) return { ok: false, reason: 'not_sponsor_source' }
    tx = parsed
  } catch {
    return { ok: false, reason: 'unreadable' }
  }

  if (tx.source !== sponsor.publicKey()) return { ok: false, reason: 'not_sponsor_source' }

  const [op] = tx.operations
  if (tx.operations.length !== 1 || op === undefined || op.type !== 'invokeHostFunction') {
    return { ok: false, reason: 'not_contract_call' }
  }
  if (op.source !== undefined && op.source !== sponsor.publicKey()) {
    return { ok: false, reason: 'not_sponsor_source' }
  }
  const auth = op.auth ?? []
  if (auth.length === 0) return { ok: false, reason: 'foreign_auth' }
  for (const entry of auth) {
    const refusal = authRefusal(entry, account)
    if (refusal !== undefined) return { ok: false, reason: refusal }
  }

  const fee = BigInt(tx.fee)
  if (fee > (options.maxFeeStroops ?? DEFAULT_MAX_FEE_STROOPS)) {
    return { ok: false, reason: 'fee_over_cap' }
  }

  // The receipt before the budget, so a stream of transactions built
  // elsewhere costs a read and never a share of the day.
  const now = options.now ?? new Date()
  let built: boolean
  try {
    const builds = options.builds ?? (await getSponsorBuilds())
    built = await builds.take(
      buildFingerprint(envelopeXdr, passphrase),
      account,
      options.network ?? activeNetwork(),
      now
    )
  } catch {
    // Unlike the budget, a receipt that cannot be read is a refusal: it is the
    // only proof the transaction is ours, and nothing falls back to the user
    // paying here.
    built = false
  }
  if (!built) return { ok: false, reason: 'not_built_here' }

  const refusal = await commitToBudget(account, fee, smartAccountLimits(env), now, options.ledger)
  if (refusal !== undefined) return { ok: false, reason: refusal }

  const turn = await (options.takeTurn ?? takeSponsorTurn)(
    sponsor.publicKey(),
    options.network ?? activeNetwork()
  ).catch(() => undefined)
  if (turn === undefined) {
    await returnToBudget(account, fee, now, options.ledger)
    return { ok: false, reason: 'busy' }
  }

  const numbered = withSequence(tx, turn.sequence, passphrase)
  numbered.sign(sponsor)
  return {
    ok: true,
    xdr: numbered.toXDR(),
    feeStroops: fee.toString(),
    release: turn.release,
  }
}
