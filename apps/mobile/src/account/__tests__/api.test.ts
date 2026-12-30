import { describe, expect, it, vi } from 'vitest'

import { createApi } from '../api'
import type { Assertion, Registration, Session } from '../types'

import { memoryStore } from './memory-store'

const SESSION: Session = { accessToken: 'a1', refreshToken: 'r1', credentialId: 'main' }
const REGISTRATION: Registration = {
  id: 'main',
  rawId: 'main',
  response: { clientDataJSON: 'c', attestationObject: 'a' },
}
const ASSERTION: Assertion = {
  id: 'main',
  response: { authenticatorData: 'd', clientDataJSON: 'c', signature: 's' },
}

interface Call {
  path: string
  token: string | null
  body: unknown
}

function setup(
  answer: (call: Call) => Response | Promise<Response>,
  session: Session | undefined = SESSION
) {
  const calls: Call[] = []
  const store = memoryStore(session)
  const send = (async (url: string, init: RequestInit) => {
    const call: Call = {
      path: url.replace('https://api', ''),
      token: new Headers(init.headers).get('authorization'),
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    }
    calls.push(call)
    return answer(call)
  }) as unknown as typeof fetch
  const onSignedOut = vi.fn()
  const api = createApi({ baseUrl: 'https://api', store, fetch: send, onSignedOut })
  return { api, calls, store, onSignedOut }
}

const json = (body: unknown, status = 200) => Response.json(body, { status })

describe('api', () => {
  it('says offline when the request never connects', async () => {
    const { api } = setup(() => Promise.reject(new TypeError('Network request failed')))
    await expect(api.challenge()).rejects.toMatchObject({ kind: 'offline' })
  })

  it('says the backend is down when it connects but never answers', async () => {
    const send = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })) as unknown as typeof fetch
    const api = createApi({
      baseUrl: 'https://api',
      store: memoryStore(),
      fetch: send,
      timeoutMs: 5,
    })
    await expect(api.challenge()).rejects.toMatchObject({ kind: 'backend-down' })
  })

  it.each([500, 503, 429, 404])('says the backend is down on a %s challenge', async (status) => {
    const { api } = setup(() => new Response('<html>', { status }))
    await expect(api.challenge()).rejects.toMatchObject({ kind: 'backend-down' })
  })

  it('refuses an answer without the field it needs', async () => {
    const { api } = setup(() => json({}))
    await expect(api.challenge()).rejects.toMatchObject({ kind: 'backend-down' })
  })

  it('takes "already registered" as registered, and a refusal as a refusal', async () => {
    await expect(setup(() => json({}, 409)).api.register(REGISTRATION)).resolves.toBeUndefined()
    await expect(setup(() => json({}, 400)).api.register(REGISTRATION)).rejects.toMatchObject({
      kind: 'rejected',
    })
  })

  it('tells an unknown passkey from a missing route', async () => {
    const unknown = setup(() => json({ error: 'unknown_credential' }, 404))
    await expect(unknown.api.verify(ASSERTION)).rejects.toMatchObject({ kind: 'no-account' })
    const missing = setup(() => new Response('<html>', { status: 404 }))
    await expect(missing.api.verify(ASSERTION)).rejects.toMatchObject({ kind: 'backend-down' })
  })

  it('refreshes once for requests that expire together, and keeps the rest of the session', async () => {
    const { api, calls, store } = setup(
      ({ path, token }) => {
        if (path === '/auth/passkey/refresh') return json({ accessToken: 'a2', refreshToken: 'r2' })
        return token === 'Bearer a2' ? json({ accounts: [] }) : json({}, 401)
      },
      { ...SESSION, remindAt: 7 }
    )
    await Promise.all([api.me(), api.me()])
    expect(calls.filter((call) => call.path === '/auth/passkey/refresh')).toHaveLength(1)
    expect(store.current()).toEqual({
      ...SESSION,
      accessToken: 'a2',
      refreshToken: 'r2',
      remindAt: 7,
    })
  })

  it('signs out when the refresh token is refused', async () => {
    const { api, store, onSignedOut } = setup(() => json({}, 401))
    await expect(api.me()).rejects.toMatchObject({ kind: 'signed-out' })
    expect(store.current()).toBeUndefined()
    expect(onSignedOut).toHaveBeenCalledOnce()
  })

  it('stays signed in when the refresh fails because the network did', async () => {
    const { api, store } = setup(({ path }) =>
      path === '/accounts/me' ? json({}, 401) : Promise.reject(new TypeError('offline'))
    )
    await expect(api.me()).rejects.toMatchObject({ kind: 'offline' })
    expect(store.current()).toEqual(SESSION)
  })

  it('does not sign back in when the person signed out during a refresh', async () => {
    const { api, store } = setup(async ({ path }) => {
      if (path !== '/auth/passkey/refresh') return json({}, 401)
      await store.clear()
      return json({ accessToken: 'a2', refreshToken: 'r2' })
    })
    await expect(api.me()).rejects.toMatchObject({ kind: 'signed-out' })
    expect(store.current()).toBeUndefined()
  })

  it('does not send a request without a session', async () => {
    const send = vi.fn()
    const api = createApi({ baseUrl: 'https://api', store: memoryStore(), fetch: send })
    await expect(api.me()).rejects.toMatchObject({ kind: 'signed-out' })
    expect(send).not.toHaveBeenCalled()
  })
})

describe('recovery', () => {
  const change = { action: 'cancel_recovery' } as const

  it('asks for a code by email, or for the address already saved', async () => {
    const { api, calls } = setup(() => Response.json({ codeId: 'c1' }))
    expect(await api.sendRecoveryCode('ada@example.com')).toBe('c1')
    await api.sendRecoveryCode()
    expect(calls.map(({ path, body }) => [path, body])).toEqual([
      ['/recovery/email/code', { email: 'ada@example.com' }],
      ['/recovery/email/code', {}],
    ])
  })

  it('tells a wrong code from a backend that is down', async () => {
    const wrong = setup(() => Response.json({}, { status: 403 }))
    await expect(wrong.api.buildRecovery(change)).rejects.toMatchObject({ kind: 'wrong-code' })
    const missing = setup(() => new Response('', { status: 404 }))
    await expect(missing.api.buildRecovery(change)).rejects.toMatchObject({ kind: 'backend-down' })
  })
})

describe('what the account server says no to', () => {
  const message = 'Move your money out first.'

  it('passes on why the account cannot be deleted', async () => {
    const { api } = setup(() => Response.json({ error: 'not_empty', message }, { status: 409 }))
    await expect(api.deleteAccount(ASSERTION, '0')).rejects.toMatchObject({
      kind: 'refused',
      message,
    })
  })

  it('passes on why a key change is not open', async () => {
    const { api } = setup(() => Response.json({ error: 'not_open', message }, { status: 400 }))
    const refused = { kind: 'refused', message }
    await expect(api.buildRecovery({ action: 'cancel_recovery' })).rejects.toMatchObject(refused)
    await expect(api.buildAddRecovery(REGISTRATION)).rejects.toMatchObject(refused)
  })

  it.each([
    ['failed', 'refused'],
    ['unconfirmed', 'unsure'],
  ])('does not take a %s key change for a done one', async (reason, kind) => {
    const { api } = setup(() => Response.json({ ok: false, reason, message }))
    await expect(api.submit('e', ASSERTION)).rejects.toMatchObject({ kind })
  })
})
