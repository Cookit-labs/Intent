import {
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  Address,
  nativeToScVal,
} from '@stellar/stellar-sdk'
import { beforeAll, describe, expect, it } from 'vitest'

import { usePgliteAsPool } from './fakes/pglite-pool'
import { SoftwarePasskey } from './fakes/software-passkey'

/**
 * The account routes against Stellar testnet: a passkey signs up, is sent XLM before its account
 * exists, and pays. Every key is made here and thrown away.
 */

const SKIP = process.env['SKIP_LIVE'] === '1'
const server = new rpc.Server('https://soroban-testnet.stellar.org')
const XLM = Asset.native().contractId(Networks.TESTNET)

const friend = Keypair.random()
const passkey = new SoftwarePasskey()
let token = ''
let address = ''

type Route = (request: Request) => Promise<Response>

async function call(route: Route, path: string, body?: unknown) {
  const response = await route(
    new Request(`https://test.local/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  )
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

async function challenge(): Promise<string> {
  const { POST } = await import('../../app/api/auth/passkey/challenge/route')
  return String((await call(POST, '/auth/passkey/challenge', {})).body['challenge'])
}

async function fund(key: Keypair) {
  const response = await fetch(`https://friendbot.stellar.org/?addr=${key.publicKey()}`)
  if (!response.ok) throw new Error(`friendbot ${response.status}`)
}

/** Sends XLM to the account the way another wallet would. */
async function sendTo(account: string, xlm: bigint) {
  const tx = new TransactionBuilder(await server.getAccount(friend.publicKey()), {
    fee: '1000000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.invokeContractFunction({
        contract: XLM,
        function: 'transfer',
        args: [
          new Address(friend.publicKey()).toScVal(),
          new Address(account).toScVal(),
          nativeToScVal(xlm * BigInt(10_000_000), { type: 'i128' }),
        ],
      })
    )
    .setTimeout(60)
    .build()
  const ready = await server.prepareTransaction(tx)
  ready.sign(friend)
  const { hash } = await server.sendTransaction(ready)
  expect((await server.pollTransaction(hash, { attempts: 30 })).status).toBe('SUCCESS')
}

describe.skipIf(SKIP)('an account on testnet', () => {
  beforeAll(async () => {
    process.env['AUTH_SECRET'] = 'a-secret-only-for-this-test-run-0123456789'
    const sponsor = Keypair.random()
    process.env['SPONSOR_SECRET_KEY'] = sponsor.secret()
    await Promise.all([usePgliteAsPool(), fund(sponsor), fund(friend)])
  }, 60_000)

  it('is registered, and signs in with its passkey', async () => {
    const accounts = await import('../../app/api/accounts/route')
    const verify = await import('../../app/api/auth/passkey/verify/route')
    const credential = passkey.register(await challenge())
    const made = await call(accounts.POST, '/accounts', { credential })
    expect(made.status).toBe(200)
    address = (made.body['accounts'] as { address: string }[])[0]?.address ?? ''
    expect(address).toMatch(/^C[A-Z2-7]{55}$/)

    // The same answer again is refused: its challenge is used up.
    expect((await call(accounts.POST, '/accounts', { credential })).status).toBe(400)

    const stranger = new SoftwarePasskey().sign(await challenge())
    const unknown = await call(verify.POST, '/auth/passkey/verify', { credential: stranger })
    expect(unknown.status).toBe(404)

    const answer = passkey.sign(await challenge())
    const signed = await call(verify.POST, '/auth/passkey/verify', { credential: answer })
    expect(signed.status).toBe(200)
    token = String(signed.body['accessToken'])
  }, 60_000)

  it('pays from money it was sent before it existed, exactly once', async () => {
    const [me, build, submit] = await Promise.all([
      import('../../app/api/accounts/me/route'),
      import('../../app/api/accounts/build/route'),
      import('../../app/api/accounts/submit/route'),
    ])
    await sendTo(address, BigInt(50))
    const summary = await call(me.GET, '/accounts/me')
    expect(summary.body).toMatchObject({ accounts: [{ chain: 'stellar', address }] })

    const pay = { action: 'transfer', asset: 'XLM', amount: '3', to: friend.publicKey() }
    const tooMuch = await call(build.POST, '/accounts/build', { ...pay, amount: '51' })
    expect(tooMuch.body['message']).toMatch(/You have 50 XLM/)

    const built = await call(build.POST, '/accounts/build', pay)
    expect(built.body).toMatchObject({ envelope: expect.any(String) as string })
    const { envelope, payload } = built.body as { envelope: string; payload: string }

    const thief = { ...new SoftwarePasskey().sign(payload), id: passkey.id }
    const stolen = await call(submit.POST, '/accounts/submit', { envelope, credential: thief })
    expect(stolen.body).toMatchObject({ ok: false, reason: 'wrong_passkey' })

    const approved = { envelope, credential: passkey.sign(payload) }
    const paid = await call(submit.POST, '/accounts/submit', approved)
    expect(paid.body).toMatchObject({ ok: true })
    console.log('paid', paid.body['explorerUrl'])

    const again = await call(submit.POST, '/accounts/submit', approved)
    expect(again.body).toEqual(paid.body)

    const left = await call(build.POST, '/accounts/build', { ...pay, amount: '48' })
    expect(left.body['message']).toMatch(/You have 47 XLM/)
  }, 150_000)

  it('refuses a request without a token', async () => {
    const me = await import('../../app/api/accounts/me/route')
    token = 'nonsense'
    expect((await call(me.GET, '/accounts/me')).status).toBe(401)
  })
})
