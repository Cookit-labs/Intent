import {
  Account,
  Address,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'

import {
  AccountError,
  type AccountProblem,
  type AssetLimit,
  type ChainAccountAdapter,
  type Transfer,
  type Unsigned,
} from '../types'
import type { SignedAssertion } from '../webauthn'

import { accountSalt, predictStellarAddress, sha256 } from './address'
import type { StellarDeployment } from './deployments'

/** Enough to be accepted first when the network is busy. Only what is needed gets charged. */
const BASE_FEE = '100000'
/** How long an approval can be used, at about five seconds a ledger. */
export const APPROVAL_LEDGERS = 60
/** The sent transaction dies after this, so a lost one is known to be dead. */
export const SEND_SECONDS = 60

/** The account contract's own error codes. */
const PROBLEMS: Record<number, AccountProblem> = {
  12: 'no_limit',
  13: 'payment_limit',
  14: 'daily_limit',
}

interface Call {
  account: string
  contract: string
  fn: string
  args: string[]
  entry: string
  validUntil: number
  ruleIds: number[]
}

const bytes = (value: Uint8Array) => xdr.ScVal.scvBytes(value)
const address = (value: string) => new Address(value).toScVal()

/** A Soroban struct: a map with its field names in order. */
const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(
    Object.entries(fields)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, val]) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val }))
  )

/** A call and every call inside it. Each one needs a rule id. */
function countCalls(call: xdr.SorobanAuthorizedInvocation): number {
  return call.subInvocations.reduce((sum, inner) => sum + countCalls(inner), 1)
}

export interface StellarAccountsOptions {
  deployment: StellarDeployment
  networkPassphrase: string
  rpcUrl: string
  /** For tests. */
  server?: Pick<rpc.Server, 'simulateTransaction' | 'getLedgerEntries'>
}

/** Accounts opened by Intent's factory on Stellar. */
export function createStellarAccounts({
  deployment,
  networkPassphrase,
  rpcUrl,
  server = new rpc.Server(rpcUrl),
}: StellarAccountsOptions): ChainAccountAdapter {
  // The sequence number is a placeholder: whoever sends the transaction numbers it.
  const build = (payer: string, operation: xdr.Operation) =>
    new TransactionBuilder(new Account(payer, '0'), { fee: BASE_FEE, networkPassphrase })
      .addOperation(operation)
      .setTimeout(SEND_SECONDS)
      .build()

  const invoke = (
    contract: string,
    fn: string,
    args: xdr.ScVal[],
    auth: xdr.SorobanAuthorizationEntry[] = []
  ) => Operation.invokeContractFunction({ contract, function: fn, args, auth })

  async function simulate(tx: ReturnType<typeof build>) {
    const result = await server.simulateTransaction(tx)
    if (rpc.Api.isSimulationError(result)) throw refusal(result)
    return result
  }

  // Reads change nothing and have no payer, so the network is asked as nobody.
  async function read(contract: string, fn: string, ...args: xdr.ScVal[]): Promise<unknown> {
    const result = await simulate(build(NOBODY, invoke(contract, fn, args)))
    const value: unknown =
      result.result === undefined ? undefined : scValToNative(result.result.retval)
    return value
  }

  /** What the account's keys sign: not Soroban's payload directly, so it fits no other account. */
  function digestOf(call: Pick<Call, 'account' | 'ruleIds'>, payload: Uint8Array): Buffer {
    return sha256(
      struct({
        account: address(call.account),
        context_rule_ids: ruleIdsVal(call.ruleIds),
        signature_payload: bytes(payload),
      }).toXdr()
    )
  }

  async function prepare(
    account: string,
    contract: string,
    fn: string,
    args: xdr.ScVal[],
    payer: string
  ): Promise<Unsigned> {
    const keys = (await read(account, 'keys')) as { phone?: unknown; rule_id: number }
    if (keys.phone !== undefined && keys.phone !== null) throw new AccountError('needs_two_keys')

    const recorded = await simulate(build(payer, invoke(contract, fn, args)))
    const [entry, ...others] = recorded.result?.auth ?? []
    if (entry === undefined || others.length > 0) throw new AccountError('refused')

    const call: Call = {
      account,
      contract,
      fn,
      args: args.map((arg) => arg.toXdr('base64')),
      entry: entry.toXdr('base64'),
      validUntil: recorded.latestLedger + APPROVAL_LEDGERS,
      ruleIds: Array<number>(countCalls(entry.rootInvocation)).fill(keys.rule_id),
    }
    let digest: Buffer | undefined
    await authorizeEntry(
      entry,
      (_preimage, payload) => {
        digest = digestOf(call, payload)
        return Promise.resolve({ signatureScVal: xdr.ScVal.scvVoid() })
      },
      call.validUntil,
      networkPassphrase
    )
    if (digest === undefined) throw new AccountError('refused')
    return { payload: digest.toString('base64url'), state: JSON.stringify(call) }
  }

  return {
    chain: 'stellar',

    predictAddress: (publicKey) =>
      predictStellarAddress(deployment.factory, publicKey, networkPassphrase),

    async isDeployed(account) {
      const key = xdr.LedgerKey.contractData(
        new xdr.LedgerKeyContractData({
          contract: new Address(account).toScAddress(),
          key: xdr.ScVal.scvLedgerKeyContractInstance(),
          durability: xdr.ContractDataDurability.persistent,
        })
      )
      return (await server.getLedgerEntries(key)).entries.length > 0
    },

    balance: async (account, asset) =>
      BigInt((await read(asset, 'balance', address(account))) as bigint),

    async limit(account, asset): Promise<AssetLimit | undefined> {
      const info = (await read(account, 'limit', address(asset))) as
        | { daily: bigint; per_payment: bigint; spent: bigint }
        | null
        | undefined
      if (info === undefined || info === null) return undefined
      return { dailyUnits: info.daily, perPaymentUnits: info.per_payment, spentUnits: info.spent }
    },

    async buildDeploy(publicKey, payer) {
      const args = [bytes(publicKey), bytes(accountSalt())]
      const tx = build(payer, invoke(deployment.factory, 'deploy', args))
      return rpc
        .assembleTransaction(tx, await simulate(tx))
        .build()
        .toXDR()
    },

    buildTransfer: (account, { asset, units, to }: Transfer, payer) =>
      prepare(
        account,
        asset,
        'transfer',
        [address(account), address(to), nativeToScVal(units, { type: 'i128' })],
        payer
      ),

    async complete(state, assertion: SignedAssertion, payer) {
      const call = JSON.parse(state) as Call
      const proof = struct({
        signature: bytes(assertion.signature),
        authenticator_data: bytes(assertion.authenticatorData),
        client_data: bytes(assertion.clientData),
      }).toXdr()
      const keys = (await read(call.account, 'keys')) as { cloud: Uint8Array }
      const signer = xdr.ScVal.scvVec([
        xdr.ScVal.scvSymbol('External'),
        address(deployment.passkeyVerifier),
        bytes(keys.cloud),
      ])
      const approved = await authorizeEntry(
        xdr.SorobanAuthorizationEntry.fromXdr(call.entry, 'base64'),
        () =>
          Promise.resolve({
            signatureScVal: struct({
              context_rule_ids: ruleIdsVal(call.ruleIds),
              signers: xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: signer, val: bytes(proof) })]),
            }),
          }),
        call.validUntil,
        networkPassphrase
      )
      const args = call.args.map((arg) => xdr.ScVal.fromXdr(arg, 'base64'))
      const tx = build(payer, invoke(call.contract, call.fn, args, [approved]))
      const checked = await simulate(tx)
      if (checked.latestLedger >= call.validUntil) throw new AccountError('approval_expired')
      return rpc.assembleTransaction(tx, checked).build().toXDR()
    },
  }
}

const NOBODY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF'

const ruleIdsVal = (ids: number[]) => xdr.ScVal.scvVec(ids.map((id) => xdr.ScVal.scvU32(id)))

/** The network only says that an account refused. Its reason is in the events. */
function refusal(result: rpc.Api.SimulateTransactionErrorResponse): AccountError {
  const seen = `${result.error} ${JSON.stringify(result.events)}`
  for (const [code, problem] of Object.entries(PROBLEMS)) {
    if (new RegExp(`Contract, #${code}\\b|"contract":${code}\\b`).test(seen)) {
      return new AccountError(problem, { cause: result.error })
    }
  }
  return new AccountError('refused', { cause: result.error })
}
