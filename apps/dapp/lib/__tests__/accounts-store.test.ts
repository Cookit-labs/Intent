import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  ACCOUNTS_DDL,
  CHALLENGE_SECONDS,
  REFRESH_GRACE_SECONDS,
  REFRESH_SECONDS,
  createAccountStore,
  type AccountStore,
} from '../accounts/store'

const NOW = new Date('2026-12-29T12:00:00Z')
const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)

let store: AccountStore

async function columns(db: PGlite) {
  const { rows } = await db.query(
    `SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns
     WHERE table_schema = 'public' ORDER BY table_name, column_name`
  )
  return rows
}

beforeAll(async () => {
  const db = await PGlite.create()
  store = createAccountStore(async (sql, params) => {
    const { rows } = await db.query(sql, params)
    return { rows: rows as Record<string, unknown>[] }
  })
  await store.ensureSchema()
}, 60_000)

describe('the schema', () => {
  it('is the same in the migration and in the code', async () => {
    const [migrated, coded] = [await PGlite.create(), await PGlite.create()]
    const file = '../../../../packages/db/migrations/020_smart_accounts.sql'
    await migrated.exec(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'))
    for (const statement of ACCOUNTS_DDL) await coded.exec(statement)
    expect(await columns(coded)).toEqual(await columns(migrated))
  }, 60_000)
})

describe('challenges', () => {
  it('work once, and only for two minutes', async () => {
    const challenge = await store.newChallenge(NOW)
    expect(await store.takeChallenge(challenge, later(CHALLENGE_SECONDS))).toBe(false)
    expect(await store.takeChallenge(challenge, later(CHALLENGE_SECONDS - 1))).toBe(true)
    expect(await store.takeChallenge(challenge, NOW)).toBe(false)
    expect(await store.takeChallenge('never given out', NOW)).toBe(false)
  })
})

describe('refresh tokens', () => {
  it('are swapped on every use', async () => {
    const userId = randomUUID()
    const first = await store.signIn(userId, NOW)
    const second = await store.rotate(first, NOW)
    expect(second?.userId).toBe(userId)
    expect(second?.token).not.toBe(first)
    expect((await store.rotate(second?.token ?? '', NOW))?.userId).toBe(userId)
  })

  it('can be asked for again for a minute, when the answer was lost', async () => {
    const first = await store.signIn(randomUUID(), NOW)
    await store.rotate(first, NOW)
    expect(await store.rotate(first, later(REFRESH_GRACE_SECONDS))).toBeDefined()
  })

  it('end the whole sign-in when an old one comes back', async () => {
    const first = await store.signIn(randomUUID(), NOW)
    const second = await store.rotate(first, NOW)
    expect(await store.rotate(first, later(REFRESH_GRACE_SECONDS + 1))).toBeUndefined()
    expect(await store.rotate(second?.token ?? '', later(61))).toBeUndefined()
  })

  it('run out after 30 days', async () => {
    const token = await store.signIn(randomUUID(), NOW)
    expect(await store.rotate(token, later(REFRESH_SECONDS))).toBeUndefined()
  })

  it('are revoked for one device only', async () => {
    const userId = randomUUID()
    const [phone, tablet] = [await store.signIn(userId, NOW), await store.signIn(userId, NOW)]
    await store.revoke(phone)
    expect(await store.rotate(phone, NOW)).toBeUndefined()
    expect(await store.rotate(tablet, NOW)).toBeDefined()
  })
})

describe('accounts', () => {
  it('are one per passkey, and gone once erased', async () => {
    const account = {
      chain: 'stellar',
      network: 'testnet' as const,
      address: 'C1',
      credentialId: 'passkey-1',
      publicKey: Buffer.from([4, 1, 2]),
    }
    expect(await store.addAccount(account)).toBe(true)
    expect(await store.addAccount({ ...account, address: 'C2' })).toBe(false)
    const found = await store.byCredential('passkey-1', 'testnet')
    expect(found).toMatchObject({ address: 'C1' })
    expect(Buffer.from(found?.publicKey ?? []).equals(account.publicKey)).toBe(true)
    expect(await store.byCredential('passkey-1', 'mainnet')).toBeUndefined()

    const userId = found?.userId ?? ''
    const token = await store.signIn(userId)
    await store.erase(userId)
    expect(await store.byUser(userId, 'testnet')).toBeUndefined()
    expect(await store.rotate(token)).toBeUndefined()
  })
})

describe('payments', () => {
  const add = (userId: string) =>
    store.addPayment({
      userId,
      network: 'testnet',
      account: 'C1',
      payload: 'p',
      state: '{}',
      expiresAt: later(60),
    })

  it('are only seen by their owner', async () => {
    const userId = randomUUID()
    const id = await add(userId)
    expect(await store.payment(id, userId)).toMatchObject({ payload: 'p', state: '{}' })
    expect(await store.payment(id, randomUUID())).toBeUndefined()
  })

  it('are sent by one request only, and not after they run out', async () => {
    const id = await add(randomUUID())
    expect(await store.claimPayment(id, later(60))).toBe(false)
    const claims = await Promise.all([1, 2, 3].map(() => store.claimPayment(id, NOW)))
    expect(claims.filter(Boolean)).toHaveLength(1)
  })

  it('can be tried again only if they never went out', async () => {
    const id = await add(randomUUID())
    await store.claimPayment(id, NOW)
    await store.unclaimPayment(id)
    expect(await store.claimPayment(id, NOW)).toBe(true)
    expect(await store.sendingAs(id, 'hash')).toBe(true)
    await store.unclaimPayment(id)
    expect(await store.claimPayment(id, NOW)).toBe(false)
  })

  it('are not sent after being given up on', async () => {
    const id = await add(randomUUID())
    await store.settlePayment(id, '{"ok":false}')
    expect(await store.sendingAs(id, 'hash')).toBe(false)
  })
})

describe('transfers', () => {
  const owner = (n: number) => ({
    chain: 'stellar',
    network: 'testnet' as const,
    address: `CTRANSFERS${n}`,
    credentialId: `transfers-${n}`,
    publicKey: new Uint8Array(65),
  })
  const moved = (id: string, seconds: number) => ({
    id,
    direction: 'in' as const,
    code: 'XLM',
    units: BigInt(10_000_000),
    other: 'GFRIEND',
    hash: `hash-${id}`,
    at: later(seconds),
  })

  it('are read from when the account was made, then from where the last read ended', async () => {
    await store.addAccount(owner(1))
    const account = await store.byCredential('transfers-1', 'testnet')
    if (account === undefined) throw new Error('no account')
    expect(await store.syncedTo(account)).toBeInstanceOf(Date)
    await store.addTransfers(account, [], 1234)
    expect(await store.syncedTo(account)).toBe(1234)
  })

  it('are kept once, newest first, for their own account only', async () => {
    await store.addAccount(owner(2))
    await store.addAccount(owner(3))
    const mine = await store.byCredential('transfers-2', 'testnet')
    const theirs = await store.byCredential('transfers-3', 'testnet')
    if (mine === undefined || theirs === undefined) throw new Error('no account')
    await store.addTransfers(mine, [moved('a', 1), moved('b', 2)], 10)
    await store.addTransfers(mine, [moved('b', 2), moved('c', 3)], 20)
    // One payment between two Intent accounts is the same event for both.
    await store.addTransfers(theirs, [moved('c', 3)], 20)
    expect((await store.transfers(mine)).map(({ id }) => id)).toEqual(['c', 'b', 'a'])
    expect(await store.transfers(theirs)).toEqual([moved('c', 3)])

    await store.erase(mine.userId)
    expect(await store.transfers(mine)).toEqual([])
    expect(await store.transfers(theirs)).toHaveLength(1)
  })
})
