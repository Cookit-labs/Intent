import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createSession } from '../server/session'
import { SESSION_COOKIE } from '../server/session-constants'

/**
 * The smart-account route: a session when the gate is on, and each refusal
 * sent back with its own status and a message a person can read.
 */

const sponsorSmartAccount = vi.fn()
const submitted = vi.fn()
const release = vi.fn(async () => undefined)
let outcome: Record<string, unknown> = { ok: true, hash: 'h' }

vi.mock('../server/rate-limit', () => ({ enforceRateLimit: async () => undefined }))
vi.mock('../sponsor/smart-account', () => ({
  sponsorSmartAccount: (...args: unknown[]) => sponsorSmartAccount(...args),
}))
vi.mock('../swap/submit', () => ({
  submitSignedSwap: async (xdr: string) => {
    submitted(xdr)
    return outcome
  },
}))

import { POST } from '../../app/api/sponsor/smart-account/route'

const ACCOUNT = 'CAAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQC526'

function post(body: unknown, cookie?: string): Request {
  return new Request('http://localhost/api/sponsor/smart-account', {
    method: 'POST',
    headers: cookie === undefined ? {} : { cookie },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  process.env['AUTH_SECRET'] = 'a'.repeat(48)
  sponsorSmartAccount.mockReset()
  submitted.mockReset()
  release.mockClear()
  outcome = { ok: true, hash: 'h' }
})

afterEach(() => {
  delete process.env['AUTH_SECRET']
  delete process.env['ACCESS_GATE']
})

describe('POST /api/sponsor/smart-account', () => {
  it('refuses without a session when the gate is on, before the sponsor is asked', async () => {
    process.env['ACCESS_GATE'] = 'on'
    const res = await POST(post({ xdr: 'x', account: ACCOUNT }))
    expect(res.status).toBe(401)
    expect(await res.json()).toMatchObject({ error: 'no_session' })
    expect(sponsorSmartAccount).not.toHaveBeenCalled()
  })

  it('sponsors and submits with a session when the gate is on', async () => {
    process.env['ACCESS_GATE'] = 'on'
    sponsorSmartAccount.mockResolvedValue({
      ok: true,
      xdr: 'signed',
      feeStroops: '200000',
      release,
    })
    const res = await POST(
      post(
        { xdr: 'x', account: ACCOUNT },
        `${SESSION_COOKIE}=${createSession('tester@example.com')}`
      )
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, feeSponsored: true, feeStroops: '200000' })
    expect(submitted).toHaveBeenCalledWith('signed')
  })

  it.each([
    [{ ok: true, hash: 'h' }, 1],
    [{ ok: false, reason: 'rejected' }, 1],
    [{ ok: false, reason: 'unconfirmed', hash: 'h' }, 0],
    [{ ok: false, reason: 'network_error' }, 0],
  ])('lets the next payment go only once this one is settled: %j', async (result, times) => {
    outcome = result
    sponsorSmartAccount.mockResolvedValue({ ok: true, xdr: 's', feeStroops: '1', release })
    await POST(post({ xdr: 'x', account: ACCOUNT }))
    expect(release).toHaveBeenCalledTimes(times)
  })

  it('answers a cap with 429 and says which one', async () => {
    sponsorSmartAccount.mockResolvedValue({ ok: false, reason: 'account_count_cap' })
    const res = await POST(post({ xdr: 'x', account: ACCOUNT }))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({
      error: 'account_count_cap',
      message: 'This account has reached its sponsored transactions for today.',
    })
    expect(submitted).not.toHaveBeenCalled()
  })

  it('answers a foreign transaction with 403', async () => {
    sponsorSmartAccount.mockResolvedValue({ ok: false, reason: 'not_built_here' })
    const res = await POST(post({ xdr: 'x', account: ACCOUNT }))
    expect(res.status).toBe(403)
    expect(submitted).not.toHaveBeenCalled()
  })

  it('needs both the transaction and the account', async () => {
    expect((await POST(post({ account: ACCOUNT }))).status).toBe(400)
    expect((await POST(post({ xdr: 'x' }))).status).toBe(400)
  })
})
