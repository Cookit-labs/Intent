import { createHash, randomBytes, randomUUID } from 'node:crypto'

import type { StellarNetworkName } from '@intent/config'

import { getPool, withTimeout, type QueryFn } from '../server/db'

export interface SmartAccount {
  userId: string
  chain: string
  network: StellarNetworkName
  address: string
  credentialId: string
  publicKey: Uint8Array
}

export interface Payment {
  id: string
  userId: string
  network: StellarNetworkName
  account: string
  payload: string
  state: string
  expiresAt: Date
  sentAt?: Date
  hash?: string
  result?: string
}

export interface StoredTransfer {
  id: string
  direction: 'in' | 'out'
  code: string
  units: bigint
  /** Who sent it, or who got it. */
  other: string
  hash: string
  at: Date
}

/** The most that is shown at once. */
const TRANSFERS_SHOWN = 100

export const CHALLENGE_SECONDS = 2 * 60
export const REFRESH_SECONDS = 30 * 24 * 60 * 60
/** A phone that lost the answer to a refresh may ask again with the same token for this long. */
export const REFRESH_GRACE_SECONDS = 60

/** As `020_smart_accounts.sql` states it. Keep the two in sync. */
export const ACCOUNTS_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS smart_accounts (
    user_id        UUID         NOT NULL,
    chain          TEXT         NOT NULL,
    network        TEXT         NOT NULL,
    address        TEXT         NOT NULL,
    credential_id  TEXT         NOT NULL,
    public_key     TEXT         NOT NULL,
    deployed_at    TIMESTAMPTZ,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (credential_id, chain, network)
  )`,
  `CREATE INDEX IF NOT EXISTS smart_accounts_user_idx ON smart_accounts (user_id)`,
  `CREATE TABLE IF NOT EXISTS passkey_challenges (
    challenge   TEXT         PRIMARY KEY,
    expires_at  TIMESTAMPTZ  NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_hash  TEXT         PRIMARY KEY,
    user_id     UUID         NOT NULL,
    family      UUID         NOT NULL,
    expires_at  TIMESTAMPTZ  NOT NULL,
    used_at     TIMESTAMPTZ
  )`,
  `CREATE INDEX IF NOT EXISTS refresh_tokens_family_idx ON refresh_tokens (family)`,
  `CREATE TABLE IF NOT EXISTS account_payments (
    id          UUID         PRIMARY KEY,
    user_id     UUID         NOT NULL,
    network     TEXT         NOT NULL,
    account     TEXT         NOT NULL,
    payload     TEXT         NOT NULL,
    state       TEXT         NOT NULL,
    expires_at  TIMESTAMPTZ  NOT NULL,
    sent_at     TIMESTAMPTZ,
    hash        TEXT,
    result      TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS account_transfers (
    network    TEXT         NOT NULL,
    account    TEXT         NOT NULL,
    id         TEXT         NOT NULL,
    direction  TEXT         NOT NULL,
    code       TEXT         NOT NULL,
    units      TEXT         NOT NULL,
    other      TEXT         NOT NULL,
    hash       TEXT         NOT NULL,
    at         TIMESTAMPTZ  NOT NULL,
    PRIMARY KEY (network, account, id)
  )`,
  `CREATE TABLE IF NOT EXISTS account_transfers_read (
    network      TEXT     NOT NULL,
    account      TEXT     NOT NULL,
    next_ledger  INTEGER  NOT NULL,
    PRIMARY KEY (network, account)
  )`,
]

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')
const after = (now: Date, seconds: number) => new Date(now.getTime() + seconds * 1000).toISOString()

export type AccountStore = ReturnType<typeof createAccountStore>

export function createAccountStore(query: QueryFn) {
  const toAccount = (row: Record<string, unknown>): SmartAccount => ({
    userId: String(row['user_id']),
    chain: String(row['chain']),
    network: row['network'] as StellarNetworkName,
    address: String(row['address']),
    credentialId: String(row['credential_id']),
    publicKey: Buffer.from(String(row['public_key']), 'hex'),
  })

  async function addToken(userId: string, family: string, now: Date): Promise<string> {
    const token = randomBytes(32).toString('base64url')
    await query(
      `INSERT INTO refresh_tokens (token_hash, user_id, family, expires_at) VALUES ($1, $2, $3, $4)`,
      [hashOf(token), userId, family, after(now, REFRESH_SECONDS)]
    )
    return token
  }

  return {
    async ensureSchema(): Promise<void> {
      for (const statement of ACCOUNTS_DDL) await query(statement)
    },

    async newChallenge(now = new Date()): Promise<string> {
      const challenge = randomBytes(32).toString('base64url')
      await query(`DELETE FROM passkey_challenges WHERE expires_at < $1`, [now.toISOString()])
      await query(`INSERT INTO passkey_challenges (challenge, expires_at) VALUES ($1, $2)`, [
        challenge,
        after(now, CHALLENGE_SECONDS),
      ])
      return challenge
    },

    /** Uses a challenge up. One statement, so it can't be used twice. */
    async takeChallenge(challenge: string, now = new Date()): Promise<boolean> {
      const { rows } = await query(
        `DELETE FROM passkey_challenges WHERE challenge = $1 AND expires_at > $2 RETURNING challenge`,
        [challenge, now.toISOString()]
      )
      return rows.length > 0
    },

    /** False when this passkey already has an account on the network. */
    async addAccount(account: Omit<SmartAccount, 'userId'>): Promise<boolean> {
      const { rows } = await query(
        `INSERT INTO smart_accounts (user_id, chain, network, address, credential_id, public_key)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (credential_id, chain, network) DO NOTHING
         RETURNING user_id`,
        [
          randomUUID(),
          account.chain,
          account.network,
          account.address,
          account.credentialId,
          Buffer.from(account.publicKey).toString('hex'),
        ]
      )
      return rows.length > 0
    },

    async byCredential(
      credentialId: string,
      network: StellarNetworkName
    ): Promise<SmartAccount | undefined> {
      const { rows } = await query(
        `SELECT * FROM smart_accounts WHERE credential_id = $1 AND network = $2`,
        [credentialId, network]
      )
      return rows[0] === undefined ? undefined : toAccount(rows[0])
    },

    async byUser(userId: string, network: StellarNetworkName): Promise<SmartAccount | undefined> {
      const { rows } = await query(
        `SELECT * FROM smart_accounts WHERE user_id = $1 AND network = $2`,
        [userId, network]
      )
      return rows[0] === undefined ? undefined : toAccount(rows[0])
    },

    /** Whether anyone has an account at this address. */
    async isAccount(address: string, network: StellarNetworkName): Promise<boolean> {
      const { rows } = await query(
        `SELECT 1 FROM smart_accounts WHERE address = $1 AND network = $2`,
        [address, network]
      )
      return rows.length > 0
    },

    async markDeployed(address: string): Promise<void> {
      await query(
        `UPDATE smart_accounts SET deployed_at = now() WHERE address = $1 AND deployed_at IS NULL`,
        [address]
      )
    },

    /** A refresh token for a new sign-in. */
    signIn: (userId: string, now = new Date()): Promise<string> =>
      addToken(userId, randomUUID(), now),

    /** Swaps a refresh token for the next one. Using an old one again ends that sign-in. */
    async rotate(
      token: string,
      now = new Date()
    ): Promise<{ userId: string; token: string } | undefined> {
      const hash = hashOf(token)
      const { rows: fresh } = await query(
        `UPDATE refresh_tokens SET used_at = $2
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
         RETURNING user_id, family`,
        [hash, now.toISOString()]
      )
      let row = fresh[0]
      if (row === undefined) {
        const { rows } = await query(
          `SELECT user_id, family, used_at FROM refresh_tokens
           WHERE token_hash = $1 AND expires_at > $2`,
          [hash, now.toISOString()]
        )
        row = rows[0]
        if (row === undefined) return undefined
        const usedAt = new Date(String(row['used_at'])).getTime()
        if (now.getTime() - usedAt > REFRESH_GRACE_SECONDS * 1000) {
          await query(`DELETE FROM refresh_tokens WHERE family = $1`, [row['family']])
          return undefined
        }
      }
      const userId = String(row['user_id'])
      return { userId, token: await addToken(userId, String(row['family']), now) }
    },

    /** Signs one device out. */
    async revoke(token: string): Promise<void> {
      await query(
        `DELETE FROM refresh_tokens
         WHERE family IN (SELECT family FROM refresh_tokens WHERE token_hash = $1)`,
        [hashOf(token)]
      )
    },

    async erase(userId: string): Promise<void> {
      await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId])
      await query(`DELETE FROM account_payments WHERE user_id = $1`, [userId])
      for (const table of ['account_transfers', 'account_transfers_read']) {
        await query(
          `DELETE FROM ${table}
           WHERE (network, account) IN (SELECT network, address FROM smart_accounts WHERE user_id = $1)`,
          [userId]
        )
      }
      await query(`DELETE FROM smart_accounts WHERE user_id = $1`, [userId])
    },

    /** Where to go on reading what moved: a ledger, or the time the account was made. */
    async syncedTo({ address, network }: SmartAccount): Promise<number | Date> {
      const { rows } = await query(
        `SELECT next_ledger FROM account_transfers_read WHERE account = $1 AND network = $2`,
        [address, network]
      )
      if (rows[0] !== undefined) return Number(rows[0]['next_ledger'])
      const { rows: made } = await query(
        `SELECT created_at FROM smart_accounts WHERE address = $1 AND network = $2`,
        [address, network]
      )
      return new Date(String(made[0]?.['created_at']))
    },

    /** Keeps what was found, then where the next read starts, so a crash only reads twice. */
    async addTransfers(
      { address, network }: SmartAccount,
      transfers: StoredTransfer[],
      next: number
    ): Promise<void> {
      for (const { id, direction, code, units, other, hash, at } of transfers) {
        await query(
          `INSERT INTO account_transfers
             (network, account, id, direction, code, units, other, hash, at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (network, account, id) DO NOTHING`,
          [network, address, id, direction, code, String(units), other, hash, at.toISOString()]
        )
      }
      await query(
        `INSERT INTO account_transfers_read (network, account, next_ledger) VALUES ($1, $2, $3)
         ON CONFLICT (network, account) DO UPDATE SET next_ledger = EXCLUDED.next_ledger`,
        [network, address, next]
      )
    },

    async transfers({ address, network }: SmartAccount): Promise<StoredTransfer[]> {
      const { rows } = await query(
        `SELECT * FROM account_transfers WHERE account = $1 AND network = $2
         ORDER BY at DESC, id DESC LIMIT ${TRANSFERS_SHOWN}`,
        [address, network]
      )
      return rows.map((row) => ({
        id: String(row['id']),
        direction: row['direction'] as StoredTransfer['direction'],
        code: String(row['code']),
        units: BigInt(String(row['units'])),
        other: String(row['other']),
        hash: String(row['hash']),
        at: new Date(String(row['at'])),
      }))
    },

    async addPayment(payment: Omit<Payment, 'id'>): Promise<string> {
      const id = randomUUID()
      await query(
        `INSERT INTO account_payments (id, user_id, network, account, payload, state, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          payment.userId,
          payment.network,
          payment.account,
          payment.payload,
          payment.state,
          payment.expiresAt.toISOString(),
        ]
      )
      return id
    },

    async payment(id: string, userId: string): Promise<Payment | undefined> {
      const { rows } = await query(
        `SELECT * FROM account_payments WHERE id = $1 AND user_id = $2`,
        [id, userId]
      )
      const row = rows[0]
      if (row === undefined) return undefined
      return {
        id,
        userId,
        network: row['network'] as StellarNetworkName,
        account: String(row['account']),
        payload: String(row['payload']),
        state: String(row['state']),
        expiresAt: new Date(String(row['expires_at'])),
        ...(row['sent_at'] === null ? {} : { sentAt: new Date(String(row['sent_at'])) }),
        ...(row['hash'] === null ? {} : { hash: String(row['hash']) }),
        ...(row['result'] === null ? {} : { result: String(row['result']) }),
      }
    },

    /** Whether the caller is the one to send it. One statement, so there is only ever one. */
    async claimPayment(id: string, now = new Date()): Promise<boolean> {
      const { rows } = await query(
        `UPDATE account_payments SET sent_at = $2
         WHERE id = $1 AND sent_at IS NULL AND expires_at > $2 RETURNING id`,
        [id, now.toISOString()]
      )
      return rows.length > 0
    },

    /** Lets a payment that never went out be sent again. */
    async unclaimPayment(id: string): Promise<void> {
      await query(`UPDATE account_payments SET sent_at = NULL WHERE id = $1 AND hash IS NULL`, [id])
    },

    /** Notes the hash before it goes out. False when the payment was given up on meanwhile. */
    async sendingAs(id: string, hash: string): Promise<boolean> {
      const { rows } = await query(
        `UPDATE account_payments SET hash = $2, sent_at = now()
         WHERE id = $1 AND result IS NULL RETURNING id`,
        [id, hash]
      )
      return rows.length > 0
    },

    async settlePayment(id: string, result: string): Promise<void> {
      await query(`UPDATE account_payments SET result = $2 WHERE id = $1`, [id, result])
    },
  }
}

const TIMEOUT_MS = 5_000

const globalForAccounts = globalThis as unknown as { intentAccountsSchema?: Promise<void> }

export async function getAccountStore(): Promise<AccountStore> {
  const pool = getPool()
  const store = createAccountStore(async (sql, params) => {
    const result = await withTimeout(pool.query(sql, params), TIMEOUT_MS)
    return { rows: result.rows as Record<string, unknown>[] }
  })
  globalForAccounts.intentAccountsSchema ??= store.ensureSchema().catch((e: unknown) => {
    delete globalForAccounts.intentAccountsSchema
    throw e
  })
  await globalForAccounts.intentAccountsSchema
  return store
}
