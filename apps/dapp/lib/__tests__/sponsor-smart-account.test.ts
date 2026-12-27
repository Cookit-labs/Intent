import {
  Account,
  Address,
  Keypair,
  Networks,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk'
import { describe, expect, it } from 'vitest'

import type { QueryFn } from '../server/db'
import { createSponsorBuilds } from '../server/sponsor-builds'
import { createSponsorLedger } from '../server/sponsor-ledger'
import {
  buildFingerprint,
  recordSponsoredBuild,
  sponsorSmartAccount,
} from '../sponsor/smart-account'
import { fakeSponsorLedgerDb } from './fakes/sponsor-ledger-db'

/**
 * Sponsorship for smart accounts: the sponsor is the source, the account
 * authorises its own call, and the sponsor signs only what the account
 * service built, once, within the day's caps.
 */

const sponsor = Keypair.random()
const smart = StrKey.encodeContract(Buffer.alloc(32, 1))
const stranger = StrKey.encodeContract(Buffer.alloc(32, 2))
const usdc = StrKey.encodeContract(Buffer.alloc(32, 3))
const NOW = new Date('2026-12-23T12:00:00Z')
const PASSPHRASE = Networks.TESTNET

/** In-memory `sponsor_builds`. */
function fakeBuildsDb(): QueryFn {
  const rows = new Map<string, { account: string; network: string; expiresAt: string }>()
  return async (rawSql, params = []) => {
    const sql = rawSql.replace(/\s+/g, ' ').trim()
    const p = params as string[]
    if (
      sql.startsWith('CREATE') ||
      sql.startsWith('DELETE FROM sponsor_builds WHERE expires_at <')
    ) {
      return { rows: [] }
    }
    if (sql.startsWith('INSERT INTO sponsor_builds')) {
      const [fingerprint, account, network, expiresAt] = p as [string, string, string, string]
      if (!rows.has(fingerprint)) rows.set(fingerprint, { account, network, expiresAt })
      return { rows: [] }
    }
    if (sql.startsWith('DELETE FROM sponsor_builds WHERE fingerprint')) {
      const [fingerprint, account, network, now] = p as [string, string, string, string]
      const row = rows.get(fingerprint)
      if (
        row === undefined ||
        row.account !== account ||
        row.network !== network ||
        row.expiresAt <= now
      ) {
        return { rows: [] }
      }
      rows.delete(fingerprint)
      return { rows: [{ fingerprint }] }
    }
    throw new Error(`fake builds db: unrecognised statement: ${sql}`)
  }
}

function addressCredentials(
  account: string,
  signature: xdr.ScVal = xdr.ScVal.scvVoid()
): xdr.SorobanCredentials {
  return xdr.SorobanCredentials.sorobanCredentialsAddress(
    new xdr.SorobanAddressCredentials({
      address: new Address(account).toScAddress(),
      nonce: BigInt(7),
      signatureExpirationLedger: 1000,
      signature,
    })
  )
}

function transferAuth(credentials: xdr.SorobanCredentials): xdr.SorobanAuthorizationEntry {
  return new xdr.SorobanAuthorizationEntry({
    credentials,
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(usdc).toScAddress(),
          functionName: 'transfer',
          args: [],
        })
      ),
      subInvocations: [],
    }),
  })
}

/** Fixed once: two builds a second apart would otherwise be different transactions. */
const EXPIRES_AT = Math.floor(Date.now() / 1000) + 60

/** A USDC transfer from the smart account, built on the sponsor's account. */
function transfer(
  auth: xdr.SorobanAuthorizationEntry[] = [transferAuth(addressCredentials(smart))],
  options: { source?: string; fee?: string } = {}
): string {
  return new TransactionBuilder(new Account(options.source ?? sponsor.publicKey(), '10'), {
    fee: options.fee ?? '200000',
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(
      Operation.invokeContractFunction({ contract: usdc, function: 'transfer', args: [], auth })
    )
    .setTimebounds(0, EXPIRES_AT)
    .build()
    .toXDR()
}

/** The same transfer with the smart account's signature on its auth entry. */
function signedByAccount(): string {
  return transfer([
    transferAuth(addressCredentials(smart, xdr.ScVal.scvBytes(Buffer.alloc(64, 9)))),
  ])
}

function setup(env: Record<string, string> = {}) {
  const ledgerDb = fakeSponsorLedgerDb()
  const builds = createSponsorBuilds(fakeBuildsDb())
  const ledger = createSponsorLedger(ledgerDb.query)
  const options = {
    env: { SPONSOR_SECRET_KEY: sponsor.secret(), ...env },
    network: 'testnet' as const,
    passphrase: PASSPHRASE,
    builds,
    ledger,
    takeTurn: async () => ({ sequence: BigInt(42), release: async () => undefined }),
    now: NOW,
  }
  const built = (envelope: string = transfer()) =>
    recordSponsoredBuild(envelope, smart, {
      network: 'testnet',
      passphrase: PASSPHRASE,
      builds,
      now: NOW,
    })
  return { options, built, ledgerDb }
}

describe('buildFingerprint', () => {
  it('is the same before and after the account signs its auth entry', () => {
    expect(buildFingerprint(signedByAccount(), PASSPHRASE)).toBe(
      buildFingerprint(transfer(), PASSPHRASE)
    )
  })

  it('changes when anything else in the transaction changes', () => {
    expect(buildFingerprint(transfer([], { fee: '300000' }), PASSPHRASE)).not.toBe(
      buildFingerprint(transfer([]), PASSPHRASE)
    )
  })
})

describe('sponsorSmartAccount', () => {
  it('signs a transfer the account service built, as its source', async () => {
    const { options, built } = setup()
    await built()

    const out = await sponsorSmartAccount(signedByAccount(), smart, options)
    expect(out).toMatchObject({ ok: true, feeStroops: '200000' })
    if (!out.ok) return

    const tx = TransactionBuilder.fromXDR(out.xdr, PASSPHRASE)
    expect('source' in tx && tx.source).toBe(sponsor.publicKey())
    expect(tx.signatures).toHaveLength(1)
    expect(sponsor.verify(tx.hash(), Buffer.from(tx.signatures[0]!.signature.toXdrObject()))).toBe(
      true
    )
  })

  it('numbers the transaction when it is sent, and keeps what the account signed', async () => {
    const { options, built } = setup()
    await built()
    const out = await sponsorSmartAccount(signedByAccount(), smart, options)
    if (!out.ok) throw new Error(out.reason)

    const sent = TransactionBuilder.fromXDR(out.xdr, PASSPHRASE) as Transaction
    const signed = TransactionBuilder.fromXDR(signedByAccount(), PASSPHRASE) as Transaction
    expect(signed.sequence).toBe('11')
    expect(sent.sequence).toBe('42')
    expect(sent.fee).toBe(signed.fee)
    expect(sent.timeBounds).toEqual(signed.timeBounds)
    const operation = (tx: Transaction) => tx.toEnvelope().toXdrObject()
    const [a, b] = [operation(sent), operation(signed)]
    if (a.type !== 2 || b.type !== 2) throw new Error('not v1')
    expect(a.v1.tx.operations).toEqual(b.v1.tx.operations)
  })

  it('refuses when the sponsor stays busy, and gives the fee back', async () => {
    const { options, built, ledgerDb } = setup()
    await built()
    expect(
      await sponsorSmartAccount(signedByAccount(), smart, {
        ...options,
        takeTurn: async () => undefined,
      })
    ).toEqual({ ok: false, reason: 'busy' })
    expect(ledgerDb.rows.get(`2026-12-23|${smart}`)?.count).toBe(0)
  })

  it('refuses a transaction the account service did not build', async () => {
    const { options, ledgerDb } = setup()
    const out = await sponsorSmartAccount(signedByAccount(), smart, options)
    expect(out).toEqual({ ok: false, reason: 'not_built_here' })
    // A foreign transaction costs the day nothing.
    expect(ledgerDb.rows.size).toBe(0)
  })

  it('pays for a built transaction only once', async () => {
    const { options, built } = setup()
    await built()
    expect((await sponsorSmartAccount(signedByAccount(), smart, options)).ok).toBe(true)
    expect(await sponsorSmartAccount(signedByAccount(), smart, options)).toEqual({
      ok: false,
      reason: 'not_built_here',
    })
  })

  it('refuses a receipt that has expired', async () => {
    const { options, built } = setup()
    await built()
    const later = { ...options, now: new Date(NOW.getTime() + 10 * 60_000) }
    expect(await sponsorSmartAccount(signedByAccount(), smart, later)).toEqual({
      ok: false,
      reason: 'not_built_here',
    })
  })

  it('refuses to authorise anything as the sponsor', async () => {
    const { options, built } = setup()
    const envelope = transfer([
      transferAuth(xdr.SorobanCredentials.sorobanCredentialsSourceAccount()),
    ])
    await built(envelope)
    expect(await sponsorSmartAccount(envelope, smart, options)).toEqual({
      ok: false,
      reason: 'source_account_auth',
    })
  })

  it("refuses another account's authorisation", async () => {
    const { options } = setup()
    const envelope = transfer([transferAuth(addressCredentials(stranger))])
    expect(await sponsorSmartAccount(envelope, smart, options)).toEqual({
      ok: false,
      reason: 'foreign_auth',
    })
  })

  it('refuses a transaction whose source is not the sponsor', async () => {
    const { options } = setup()
    const envelope = transfer(undefined, { source: Keypair.random().publicKey() })
    expect(await sponsorSmartAccount(envelope, smart, options)).toEqual({
      ok: false,
      reason: 'not_sponsor_source',
    })
  })

  it('refuses a fee above the Soroban cap', async () => {
    const { options } = setup()
    const envelope = transfer(undefined, { fee: '20000000' })
    expect(await sponsorSmartAccount(envelope, smart, options)).toEqual({
      ok: false,
      reason: 'fee_over_cap',
    })
  })

  it('refuses an account that is not a contract', async () => {
    const { options } = setup()
    expect(await sponsorSmartAccount(transfer(), sponsor.publicKey(), options)).toEqual({
      ok: false,
      reason: 'invalid_account',
    })
  })

  it("refuses once the account's daily transaction cap is reached", async () => {
    const { options, built } = setup({ SPONSOR_DAILY_PER_ACCOUNT: '2' })
    const outcomes: unknown[] = []
    for (const fee of ['200000', '200001', '200002']) {
      const envelope = transfer(undefined, { fee })
      await built(envelope)
      outcomes.push(await sponsorSmartAccount(envelope, smart, options))
    }
    expect(outcomes.map((o) => (o as { ok: boolean }).ok)).toEqual([true, true, false])
    expect(outcomes[2]).toEqual({ ok: false, reason: 'account_count_cap' })
  })

  it("refuses once the account's daily fee cap is reached", async () => {
    const { options, built } = setup({ SPONSOR_DAILY_PER_ACCOUNT_XLM: '0.03' })
    const first = transfer(undefined, { fee: '200000' })
    const second = transfer(undefined, { fee: '200001' })
    await built(first)
    await built(second)
    expect((await sponsorSmartAccount(first, smart, options)).ok).toBe(true)
    expect(await sponsorSmartAccount(second, smart, options)).toEqual({
      ok: false,
      reason: 'account_fee_cap',
    })
  })

  it('does not drain the sponsor when the endpoint is spammed', async () => {
    const { options, built, ledgerDb } = setup({ SPONSOR_DAILY_PER_ACCOUNT: '5' })
    let paid = 0
    for (let i = 0; i < 50; i++) {
      const envelope = transfer(undefined, { fee: String(200_000 + i) })
      await built(envelope)
      if ((await sponsorSmartAccount(envelope, smart, options)).ok) paid++
      // And a replay of each, which is never paid for.
      if ((await sponsorSmartAccount(envelope, smart, options)).ok) paid++
    }
    expect(paid).toBe(5)
    expect(ledgerDb.rows.get(`2026-12-23|${smart}`)?.count).toBe(5)
  })

  it('pays nothing without a sponsor key', async () => {
    const { options } = setup()
    expect(await sponsorSmartAccount(transfer(), smart, { ...options, env: {} })).toEqual({
      ok: false,
      reason: 'no_sponsor',
    })
  })
})
