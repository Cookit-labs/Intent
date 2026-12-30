import { STELLAR_TESTNET_ACCOUNTS, createStellarAccounts, takesOnly } from '@intent/accounts'
import { Address, Keypair, Networks, StrKey, nativeToScVal, xdr } from '@stellar/stellar-sdk'
import { describe, expect, it, vi } from 'vitest'

/** Reading deposits and checking approvals, against a network that is made up here. */

const contract = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n))
const ACCOUNT = contract(1)
const XLM = contract(2)
const ROUTER = contract(3)
const FRIEND = Keypair.random().publicKey()
const address = (value: string) => new Address(value).toScVal()
const symbol = (value: string) => xdr.ScVal.scvSymbol(value)
const units = (value: number) => nativeToScVal(BigInt(value), { type: 'i128' })

function event(id: string, ledger: number, topic: xdr.ScVal[], value: xdr.ScVal) {
  return {
    id,
    ledger,
    topic,
    value,
    contractId: XLM,
    txHash: `hash-${id}`,
    ledgerClosedAt: '2026-12-29T12:00:00Z',
  }
}

function network(events: ReturnType<typeof event>[], latestLedger = 200_000) {
  const getEvents = vi.fn((asked: { startLedger?: number; endLedger?: number }) =>
    Promise.resolve({
      events: events.filter(
        ({ ledger }) => ledger >= (asked.startLedger ?? 0) && ledger < (asked.endLedger ?? 0)
      ),
      cursor: 'next',
    })
  )
  const server = {
    getHealth: () => Promise.resolve({ latestLedger, oldestLedger: latestLedger - 120_960 }),
    getEvents,
  }
  const accounts = createStellarAccounts({
    deployment: STELLAR_TESTNET_ACCOUNTS,
    networkPassphrase: Networks.TESTNET,
    rpcUrl: 'https://test.local',
    server: server as never,
  })
  return { accounts, getEvents }
}

describe('what moved', () => {
  it('is read as money in and money out', async () => {
    const { accounts } = network([
      event('1', 199_000, [symbol('transfer'), address(FRIEND), address(ACCOUNT)], units(50)),
      event(
        '2',
        199_100,
        [symbol('transfer'), address(ACCOUNT), address(FRIEND)],
        // Some payments carry a memo beside the amount.
        xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: symbol('amount'), val: units(20) })])
      ),
      event('3', 199_200, [symbol('mint'), address(ACCOUNT)], units(7)),
      event('4', 199_300, [symbol('transfer'), address(ACCOUNT), address(ACCOUNT)], units(9)),
    ])
    const { transfers } = await accounts.transfers(ACCOUNT, [XLM], 198_000)
    expect(
      transfers.map(({ id, direction, units: moved, other }) => [id, direction, moved, other])
    ).toEqual([
      ['1', 'in', BigInt(50), FRIEND],
      ['2', 'out', BigInt(20), FRIEND],
      ['3', 'in', BigInt(7), ''],
    ])
    expect(transfers[0]).toMatchObject({ asset: XLM, hash: 'hash-1' })
  })

  it('is asked for in parts the network accepts, with no gap between them', async () => {
    const { accounts, getEvents } = network([])
    const { next } = await accounts.transfers(ACCOUNT, [XLM], 1)
    const parts = getEvents.mock.calls
      .map(([{ startLedger = 0, endLedger = 0 }]) => [startLedger, endLedger] as const)
      .sort(([a], [b]) => a - b)
    expect(parts[0]?.[0]).toBeGreaterThan(200_000 - 120_960)
    expect(parts.every(([start, end]) => end - start < 10_000)).toBe(true)
    expect(parts.slice(1).every(([start], i) => start === parts[i]?.[1])).toBe(true)
    expect(parts.at(-1)?.[1]).toBe(200_001)
    // A little is read twice, because the next server asked may be behind this one.
    expect(next).toBeLessThan(200_000)
    expect(next).toBeGreaterThan(199_000)
  })

  it('starts a little before a time', async () => {
    const { accounts, getEvents } = network([])
    await accounts.transfers(ACCOUNT, [XLM], new Date(Date.now() - 1000 * 1000))
    const start = getEvents.mock.calls[0]?.[0].startLedger ?? 0
    expect(start).toBeLessThan(200_000 - 200)
    expect(start).toBeGreaterThan(200_000 - 1000)
  })
})

describe('what an approval may move', () => {
  const call = (
    to: string,
    fn: string,
    args: xdr.ScVal[],
    subInvocations: xdr.SorobanAuthorizedInvocation[] = []
  ) =>
    new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(to).toScAddress(),
          functionName: fn,
          args,
        })
      ),
      subInvocations,
    })
  const transfer = (amount: number, asset = XLM, from = ACCOUNT) =>
    call(asset, 'transfer', [address(from), address(ROUTER), units(amount)])
  const swap = (...inner: xdr.SorobanAuthorizedInvocation[]) => call(ROUTER, 'swap', [], inner)
  const allowed = (approved: xdr.SorobanAuthorizedInvocation) =>
    takesOnly(approved, ACCOUNT, { asset: XLM, units: BigInt(100) })

  it('is the asset and amount agreed to', () => {
    expect(allowed(swap(transfer(100)))).toBe(true)
    expect(allowed(swap(transfer(60), transfer(40)))).toBe(true)
    // Aquarius hands the swap to one of its pools, which then takes the coins.
    expect(allowed(swap(call(contract(4), 'swap', [], [transfer(100)])))).toBe(true)
  })

  it.each([
    ['more than agreed', swap(transfer(101))],
    ['more than agreed, in two parts', swap(transfer(60), transfer(41))],
    ['a negative part that hides the rest', swap(transfer(-50), transfer(150))],
    ['more than agreed, inside a pool', swap(call(contract(4), 'swap', [], [transfer(101)]))],
    ['another asset', swap(transfer(1, contract(9)))],
    ['another call to another contract', swap(call(contract(4), 'deposit', []))],
    ['an allowance', swap(call(XLM, 'approve', [address(ACCOUNT), address(ROUTER), units(1)]))],
    ['a change to the account', swap(call(ACCOUNT, 'add_signer', []))],
  ])('is never %s', (_what, approved) => {
    expect(allowed(approved)).toBe(false)
  })
})
