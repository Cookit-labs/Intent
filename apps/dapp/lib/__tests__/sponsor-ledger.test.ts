import { beforeEach, describe, expect, it } from 'vitest'

import { createSponsorLedger, type SponsorLedger } from '../server/sponsor-ledger'
import {
  DEFAULT_DAILY_BUDGET_XLM,
  DEFAULT_DAILY_PER_ACCOUNT,
  budgetLimits,
  smartAccountLimits,
  dayOf,
  describeBudget,
  withinBudget,
} from '../sponsor/budget'
import { fakeSponsorLedgerDb, type FakeSponsorLedgerDb } from './fakes/sponsor-ledger-db'

/**
 * What the sponsor has committed today, and whether it can commit more.
 *
 * The ledger is the record: one row per account per day, and a `*` row for
 * the day as a whole, both bumped by the same statement so they cannot
 * drift. The budget decision is pure — usage in, yes or no out — so the
 * arithmetic is pinned here without a sponsor key or a transaction.
 */

const DAY = '2026-09-24'
const A = 'G'.padEnd(56, 'A')
const B = 'G'.padEnd(56, 'B')

let db: FakeSponsorLedgerDb
let ledger: SponsorLedger

beforeEach(() => {
  db = fakeSponsorLedgerDb()
  ledger = createSponsorLedger(db.query)
})

describe('createSponsorLedger', () => {
  it('reports nothing spent on a day with no rows', async () => {
    expect(await ledger.usage(DAY, A)).toEqual({
      totalStroops: BigInt(0),
      totalCount: 0,
      accountStroops: BigInt(0),
      accountCount: 0,
    })
  })

  it('records a fee against the account and against the day', async () => {
    await ledger.record(DAY, A, BigInt(100))
    await ledger.record(DAY, A, BigInt(250))
    await ledger.record(DAY, B, BigInt(100))

    expect(await ledger.usage(DAY, A)).toEqual({
      totalStroops: BigInt(450),
      totalCount: 3,
      accountStroops: BigInt(350),
      accountCount: 2,
    })
  })

  it('keeps days apart', async () => {
    await ledger.record('2026-09-23', A, BigInt(100))
    await ledger.record(DAY, A, BigInt(1))

    const today = await ledger.usage(DAY, A)
    expect(today.totalStroops).toBe(BigInt(1))
    expect(today.accountCount).toBe(1)
  })

  it('answers the day total alone when no account is named', async () => {
    await ledger.record(DAY, A, BigInt(100))
    expect(await ledger.usage(DAY)).toEqual({
      totalStroops: BigInt(100),
      totalCount: 1,
      accountStroops: BigInt(0),
      accountCount: 0,
    })
  })

  it('creates the schema before anything else', async () => {
    await ledger.ensureSchema()
    expect(db.log.some((s) => s.startsWith('CREATE TABLE IF NOT EXISTS sponsor_ledger'))).toBe(true)
  })
})

describe('budgetLimits', () => {
  it('defaults to 50 XLM a day and 20 submissions an account', () => {
    expect(DEFAULT_DAILY_BUDGET_XLM).toBe(50)
    expect(DEFAULT_DAILY_PER_ACCOUNT).toBe(20)
    expect(budgetLimits({})).toEqual({
      dailyStroops: BigInt(500_000_000),
      perAccount: 20,
    })
  })

  it('reads the environment, XLM with decimals', () => {
    expect(
      budgetLimits({ SPONSOR_DAILY_BUDGET_XLM: '12.5', SPONSOR_DAILY_PER_ACCOUNT: '3' })
    ).toEqual({
      dailyStroops: BigInt(125_000_000),
      perAccount: 3,
    })
  })

  it('takes zero as zero: a budget of nothing sponsors nothing', () => {
    expect(budgetLimits({ SPONSOR_DAILY_BUDGET_XLM: '0' }).dailyStroops).toBe(BigInt(0))
    expect(budgetLimits({ SPONSOR_DAILY_PER_ACCOUNT: '0' }).perAccount).toBe(0)
  })

  it('keeps the default when a value cannot be read', () => {
    expect(budgetLimits({ SPONSOR_DAILY_BUDGET_XLM: 'lots' }).dailyStroops).toBe(
      BigInt(500_000_000)
    )
    expect(budgetLimits({ SPONSOR_DAILY_BUDGET_XLM: '-1' }).dailyStroops).toBe(BigInt(500_000_000))
    expect(budgetLimits({ SPONSOR_DAILY_PER_ACCOUNT: '2.5' }).perAccount).toBe(20)
  })
})

describe('smartAccountLimits', () => {
  it('adds a fee cap that web wallets do not have', () => {
    expect(smartAccountLimits({})).toEqual({
      ...budgetLimits({}),
      perAccountStroops: BigInt(50_000_000),
    })
    expect(smartAccountLimits({ SPONSOR_DAILY_PER_ACCOUNT_XLM: '2' }).perAccountStroops).toBe(
      BigInt(20_000_000)
    )
    expect(budgetLimits({ SPONSOR_DAILY_PER_ACCOUNT_XLM: '2' }).perAccountStroops).toBeUndefined()
  })
})

describe('withinBudget', () => {
  const limits = { dailyStroops: BigInt(1000), perAccount: 2 }
  const usage = (totalStroops: number, accountCount: number) => ({
    totalStroops: BigInt(totalStroops),
    totalCount: accountCount,
    accountStroops: BigInt(0),
    accountCount,
  })

  // Judged on the usage after the fee is reserved, so the reservation can be
  // the atomic step and this the plain comparison.
  it('holds up to and including the whole budget', () => {
    expect(withinBudget(usage(200, 1), limits)).toBe(true)
    expect(withinBudget(usage(1000, 1), limits)).toBe(true)
  })

  it('fails once the day is over budget', () => {
    expect(withinBudget(usage(1001, 1), limits)).toBe(false)
  })

  it('fails once an account is past its share for the day', () => {
    expect(withinBudget(usage(200, 2), limits)).toBe(true)
    expect(withinBudget(usage(200, 3), limits)).toBe(false)
  })
})

describe('reserving and releasing', () => {
  it('record answers with the usage after the write', async () => {
    expect(await ledger.record(DAY, A, BigInt(100))).toEqual({
      totalStroops: BigInt(100),
      totalCount: 1,
      accountStroops: BigInt(100),
      accountCount: 1,
    })
    await ledger.record(DAY, B, BigInt(50))
    expect(await ledger.record(DAY, A, BigInt(100))).toEqual({
      totalStroops: BigInt(250),
      totalCount: 3,
      accountStroops: BigInt(200),
      accountCount: 2,
    })
  })

  it('release takes a record back', async () => {
    await ledger.record(DAY, B, BigInt(50))
    await ledger.record(DAY, A, BigInt(200))
    await ledger.release(DAY, A, BigInt(200))

    expect(await ledger.usage(DAY, A)).toEqual({
      totalStroops: BigInt(50),
      totalCount: 1,
      accountStroops: BigInt(0),
      accountCount: 0,
    })
  })
})

describe('dayOf', () => {
  it('is the UTC calendar day', () => {
    expect(dayOf(new Date('2026-09-24T23:59:59.000Z'))).toBe('2026-09-24')
    expect(dayOf(new Date('2026-09-25T00:00:00.000Z'))).toBe('2026-09-25')
  })
})

describe('describeBudget', () => {
  it('reports the day in XLM, for the sponsor route', () => {
    const usage = {
      totalStroops: BigInt(12_345_600),
      totalCount: 7,
      accountStroops: BigInt(0),
      accountCount: 0,
    }
    expect(describeBudget(DAY, usage, budgetLimits({}))).toEqual({
      day: DAY,
      spentXlm: 1.23456,
      budgetXlm: 50,
      submissions: 7,
      perAccount: 20,
    })
  })
})

describe('a ledger per network', () => {
  it('keeps one network’s spend out of the other’s totals, on the same database', async () => {
    const shared = fakeSponsorLedgerDb()
    const testnet = createSponsorLedger(shared.query)
    const mainnet = createSponsorLedger(shared.query, 'mainnet')

    await testnet.record(DAY, A, BigInt(500))
    await mainnet.record(DAY, A, BigInt(7))

    expect(await testnet.usage(DAY, A)).toMatchObject({
      totalStroops: BigInt(500),
      accountStroops: BigInt(500),
      accountCount: 1,
    })
    expect(await mainnet.usage(DAY, A)).toMatchObject({
      totalStroops: BigInt(7),
      accountStroops: BigInt(7),
      accountCount: 1,
    })
  })

  it('takes a reservation back from its own network only', async () => {
    const shared = fakeSponsorLedgerDb()
    const testnet = createSponsorLedger(shared.query)
    const mainnet = createSponsorLedger(shared.query, 'mainnet')

    await testnet.record(DAY, A, BigInt(500))
    await mainnet.record(DAY, A, BigInt(500))
    await mainnet.release(DAY, A, BigInt(500))

    expect((await mainnet.usage(DAY, A)).totalStroops).toBe(BigInt(0))
    expect((await testnet.usage(DAY, A)).totalStroops).toBe(BigInt(500))
  })

  it('counts the day total per network, so one network cannot spend the other’s budget', async () => {
    const shared = fakeSponsorLedgerDb()
    const mainnet = createSponsorLedger(shared.query, 'mainnet')
    const testnet = createSponsorLedger(shared.query, 'testnet')

    await testnet.record(DAY, A, BigInt(1_000_000))
    expect((await mainnet.usage(DAY)).totalStroops).toBe(BigInt(0))
  })
})
