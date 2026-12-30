import type { ChainAccountAdapter } from '@intent/accounts'
import { randomUUID } from 'node:crypto'
import { Keypair, StrKey } from '@stellar/stellar-sdk'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { usePgliteAsPool } from './fakes/pglite-pool'
import { SoftwarePasskey } from './fakes/software-passkey'

const sponsor = vi.hoisted(() => ({
  sponsorSmartAccount: vi.fn(),
  recordSponsoredBuild: vi.fn(),
  submitSignedSwap: vi.fn(),
}))
vi.mock('../sponsor/smart-account', () => sponsor)
vi.mock('../swap/submit', async (original) => ({
  ...(await original<typeof import('../swap/submit')>()),
  submitSignedSwap: sponsor.submitSignedSwap,
  transactionHashOf: () => 'the-hash',
}))

import { buildTransfer, submitPayment } from '../accounts/payments'
import { getAccountStore, type AccountStore, type SmartAccount } from '../accounts/store'

/** What can go wrong around a payment, without a network. The live test covers the network. */

const passkey = new SoftwarePasskey()
const PAYLOAD = Buffer.alloc(32, 5).toString('base64url')
const release = vi.fn(() => Promise.resolve())
const accounts = {
  chain: 'stellar',
  complete: vi.fn(() => Promise.resolve('approved-envelope')),
} as unknown as ChainAccountAdapter

let store: AccountStore
let account: SmartAccount

beforeAll(async () => {
  process.env['SPONSOR_SECRET_KEY'] = Keypair.random().secret()
  await usePgliteAsPool()
  store = await getAccountStore()
  account = {
    userId: randomUUID(),
    chain: 'stellar',
    network: 'testnet',
    address: 'C1',
    credentialId: passkey.id,
    publicKey: passkey.publicKey,
  }
}, 60_000)

beforeEach(() => {
  vi.clearAllMocks()
  sponsor.sponsorSmartAccount.mockResolvedValue({ ok: true, xdr: 'sponsored', release })
  sponsor.submitSignedSwap.mockResolvedValue({ ok: true, hash: 'the-hash' })
})
afterEach(() => vi.unstubAllGlobals())

const horizonSays = (status: number, body: object = {}) =>
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify(body), { status })))

async function pay(credential = passkey.sign(PAYLOAD), id?: string) {
  const envelope =
    id ??
    (await store.addPayment({
      userId: account.userId,
      network: 'testnet',
      account: account.address,
      payload: PAYLOAD,
      state: '{}',
      expiresAt: new Date(Date.now() + 60_000),
    }))
  const payment = await store.payment(envelope, account.userId)
  if (payment === undefined) throw new Error('no payment')
  return {
    envelope,
    outcome: await submitPayment({ store, accounts }, account, payment, credential),
  }
}

describe('sending an approved payment', () => {
  it('sends it once, however often it is asked', async () => {
    const { envelope, outcome } = await pay()
    expect(outcome).toMatchObject({ ok: true, hash: 'the-hash' })
    expect((await pay(undefined, envelope)).outcome).toEqual(outcome)
    expect(sponsor.submitSignedSwap).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('sends nothing for another passkey or another payload', async () => {
    const thief = { ...new SoftwarePasskey().sign(PAYLOAD), id: passkey.id }
    expect((await pay(thief)).outcome).toMatchObject({ reason: 'wrong_passkey' })
    const other = passkey.sign(Buffer.alloc(32, 6).toString('base64url'))
    expect((await pay(other)).outcome).toMatchObject({ reason: 'wrong_passkey' })
    expect(sponsor.sponsorSmartAccount).not.toHaveBeenCalled()
  })

  it('never sends again while the first try has no verdict, then says what became of it', async () => {
    sponsor.submitSignedSwap.mockResolvedValue({ ok: false, reason: 'unconfirmed' })
    const { envelope, outcome } = await pay()
    expect(outcome).toMatchObject({ ok: false, reason: 'unconfirmed' })
    // It may still land and use up the sponsor's number.
    expect(release).not.toHaveBeenCalled()

    horizonSays(404)
    expect((await pay(undefined, envelope)).outcome).toMatchObject({ reason: 'unconfirmed' })
    horizonSays(200, { successful: true })
    expect((await pay(undefined, envelope)).outcome).toMatchObject({ ok: true, hash: 'the-hash' })
    expect(sponsor.submitSignedSwap).toHaveBeenCalledTimes(1)
  })

  it('can be sent again when the sponsor was busy, because nothing went out', async () => {
    sponsor.sponsorSmartAccount.mockResolvedValueOnce({ ok: false, reason: 'busy' })
    const { envelope, outcome } = await pay()
    expect(outcome).toMatchObject({ ok: false, reason: 'busy' })
    expect((await pay(undefined, envelope)).outcome).toMatchObject({ ok: true })
  })
})

describe('building a payment', () => {
  const to = Keypair.random().publicKey()
  const build = (body: Record<string, unknown>) =>
    buildTransfer({ store, accounts }, account, { asset: 'XLM', amount: '1', to, ...body })

  it.each([
    [{ asset: 'SCAMCOIN' }, /can't send SCAMCOIN/],
    [{ amount: '-1' }, /can't be sent/],
    [{ amount: '0' }, /more than zero/],
    [{ to: undefined }, /missing/],
  ])('refuses %j', async (body, why) => {
    await expect(build(body)).rejects.toThrow(why)
  })

  it('refuses an exchange address that needs a memo', async () => {
    horizonSays(200, { value: 'MQ==' })
    await expect(build({})).rejects.toThrow(/needs a memo/)
  })

  it('refuses a contract that is not an Intent account, where money could be stuck', async () => {
    const other = StrKey.encodeContract(Buffer.alloc(32, 7))
    await expect(build({ to: other })).rejects.toThrow(/isn't an Intent account/)
    await store.addAccount({ ...account, address: other, credentialId: 'someone-else' })
    // Known now, so it gets as far as reading the balance, which this network doesn't have.
    await expect(build({ to: other })).rejects.toThrow(/balance is not a function/)
  })

  it('refuses someone who does not exist on the network', async () => {
    horizonSays(404)
    await expect(build({})).rejects.toThrow(/does not exist/)
  })
})
