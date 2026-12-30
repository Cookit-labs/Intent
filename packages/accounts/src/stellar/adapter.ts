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
  type AccountTransfer,
  type AssetLimit,
  type ChainAccountAdapter,
  type ContractCall,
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
  server?: Pick<rpc.Server, 'simulateTransaction' | 'getLedgerEntries' | 'getHealth' | 'getEvents'>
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
    payer: string,
    check: (approved: xdr.SorobanAuthorizedInvocation) => boolean = () => true
  ): Promise<Unsigned> {
    const keys = (await read(account, 'keys')) as { phone?: unknown; rule_id: number }
    if (keys.phone !== undefined && keys.phone !== null) throw new AccountError('needs_two_keys')

    const recorded = await simulate(build(payer, invoke(contract, fn, args)))
    const [entry, ...others] = recorded.result?.auth ?? []
    if (entry === undefined || others.length > 0 || !check(entry.rootInvocation)) {
      throw new AccountError('refused')
    }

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

    buildCall: (account, { contract, fn, args, spends }: ContractCall, payer) =>
      prepare(
        account,
        contract,
        fn,
        args.map((arg) => xdr.ScVal.fromXdr(arg, 'base64')),
        payer,
        (approved) => takesOnly(approved, account, spends)
      ),

    async transfers(account, assets, from) {
      const { latestLedger, oldestLedger } = await server.getHealth()
      const wanted =
        typeof from === 'number'
          ? from
          : latestLedger -
            Math.ceil((Date.now() - from.getTime()) / 1000 / LEDGER_SECONDS) -
            LEDGER_MARGIN
      // The very oldest may be dropped while this is asking.
      const first = Math.max(wanted, oldestLedger + LEDGER_MARGIN)
      const starts: number[] = []
      for (let at = first; at <= latestLedger; at += EVENT_LEDGERS) starts.push(at)

      const found: AccountTransfer[] = []
      const readFrom = async (start: number) => {
        const end = Math.min(start + EVENT_LEDGERS, latestLedger + 1)
        let cursor: string | undefined
        for (;;) {
          const page = await server.getEvents({
            filters: transferFilters(account, assets),
            limit: EVENT_PAGE,
            ...(cursor === undefined ? { startLedger: start, endLedger: end } : { cursor }),
          })
          for (const event of page.events) {
            if (event.ledger < end) found.push(...readTransfer(event, account))
          }
          if (page.events.length < EVENT_PAGE || (page.events.at(-1)?.ledger ?? end) >= end) return
          cursor = page.cursor
        }
      }
      for (let i = 0; i < starts.length; i += EVENT_READS) {
        await Promise.all(starts.slice(i, i + EVENT_READS).map(readFrom))
      }
      // The next server asked may be a little behind this one, so the end is read again.
      return { transfers: found, next: Math.max(first, latestLedger - LEDGER_MARGIN) }
    },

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

/** About how long a ledger takes. */
const LEDGER_SECONDS = 5
/** Room for ledgers that took a little longer or shorter. */
const LEDGER_MARGIN = 60
/** The most ledgers the network searches in one request, less a little. */
const EVENT_LEDGERS = 9_000
const EVENT_PAGE = 100
/** How many of those requests go out at once. */
const EVENT_READS = 4

const topic = (value: xdr.ScVal) => value.toXdr('base64')

function transferFilters(account: string, assets: string[]): rpc.Api.EventFilter[] {
  const own = topic(address(account))
  const transfer = topic(xdr.ScVal.scvSymbol('transfer'))
  return [
    {
      type: 'contract',
      contractIds: assets,
      topics: [
        [transfer, own, '*', '**'],
        [transfer, '*', own, '**'],
        // An asset's issuer creates what it pays out.
        [topic(xdr.ScVal.scvSymbol('mint')), own, '**'],
      ],
    },
  ]
}

function readTransfer(event: rpc.Api.EventResponse, account: string): AccountTransfer[] {
  const [name, ...parties] = event.topic.map((value) => scValToNative(value) as unknown)
  const value = scValToNative(event.value) as bigint | { amount: bigint }
  const units = typeof value === 'bigint' ? value : value.amount
  const asset = event.contractId?.toString()
  const [from, to] = name === 'mint' ? ['', parties[0]] : parties
  // Paying yourself moves nothing.
  if (asset === undefined || from === to) return []
  const direction = to === account ? 'in' : 'out'
  return [
    {
      id: event.id,
      direction,
      asset,
      units,
      other: String(direction === 'in' ? from : to),
      hash: event.txHash,
      at: new Date(event.ledgerClosedAt),
    },
  ]
}

/**
 * Whether an approval moves nothing but `spends`, however deep the calls inside it go. An exchange
 * may hand the same call on to one of its pools. No asset has a function by that name.
 */
export function takesOnly(
  approved: xdr.SorobanAuthorizedInvocation,
  account: string,
  spends: ContractCall['spends']
): boolean {
  const top = approved.function
  if (top.type !== 'sorobanAuthorizedFunctionTypeContractFn') return false
  const passedOn = String(top.contractFn.functionName)
  if (passedOn === 'transfer') return false

  let taken = BigInt(0)
  const isAllowed = (call: xdr.SorobanAuthorizedInvocation): boolean => {
    const { function: fn } = call
    if (fn.type !== 'sorobanAuthorizedFunctionTypeContractFn') return false
    const { contractAddress, functionName, args } = fn.contractFn
    const contract = Address.fromScAddress(contractAddress).toString()
    if (contract !== spends.asset) {
      return (
        contract !== account &&
        String(functionName) === passedOn &&
        call.subInvocations.every(isAllowed)
      )
    }
    if (String(functionName) !== 'transfer' || args[0] === undefined || args[2] === undefined) {
      return false
    }
    if (String(scValToNative(args[0])) !== account) return false
    const units = BigInt(scValToNative(args[2]) as bigint)
    if (units < BigInt(0)) return false
    taken += units
    return call.subInvocations.every(isAllowed)
  }
  return approved.subInvocations.every(isAllowed) && taken <= spends.units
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
