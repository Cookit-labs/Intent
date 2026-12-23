import { Problem } from './errors'
import type {
  AccountSummary,
  Assertion,
  Registration,
  Session,
  SessionStore,
  Tokens,
} from './types'

/*
 * The only file that knows the backend's routes. They come from Cookit-labs/Intent#204 (accounts)
 * and #206 (sign-in), which are not merged yet, so names and shapes they leave open are chosen here:
 *
 *   POST /auth/passkey/challenge  {}                         -> { challenge }
 *   POST /auth/passkey/verify     { credential }             -> { accessToken, refreshToken }
 *   POST /auth/passkey/refresh    { refreshToken }           -> { accessToken, refreshToken }
 *   POST /auth/passkey/revoke     { refreshToken }           -> anything
 *   POST /accounts                { credential }             -> anything (409: already registered)
 *   GET  /accounts/me                                        -> { accounts, balanceUsd?, recoveryDevices? }
 *   POST /accounts/build          { action, role, credential } -> { envelope, payload }
 *   POST /accounts/submit         { envelope, credential }   -> anything
 */

const TIMEOUT_MS = 15_000

export interface Api {
  challenge(): Promise<string>
  register(credential: Registration): Promise<void>
  verify(credential: Assertion): Promise<Tokens>
  revoke(refreshToken: string): Promise<void>
  me(): Promise<AccountSummary>
  /** `undefined` when the account already has this recovery passkey. */
  buildAddRecovery(
    credential: Registration
  ): Promise<{ envelope: string; payload: string } | undefined>
  submit(envelope: string, credential: Assertion): Promise<void>
}

export interface ApiOptions {
  baseUrl: string
  store: SessionStore
  fetch?: typeof fetch
  timeoutMs?: number
}

export function createApi({
  baseUrl,
  store,
  fetch: send = fetch,
  timeoutMs = TIMEOUT_MS,
}: ApiOptions): Api {
  async function request(
    path: string,
    init: { method?: 'GET' | 'POST'; body?: unknown; token?: string }
  ): Promise<Response> {
    const abort = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      abort.abort()
    }, timeoutMs)

    let response: Response
    try {
      response = await send(`${baseUrl}${path}`, {
        method: init.method ?? 'POST',
        headers: {
          accept: 'application/json',
          ...(init.method === 'GET' ? {} : { 'content-type': 'application/json' }),
          ...(init.token === undefined ? {} : { authorization: `Bearer ${init.token}` }),
        },
        ...(init.method === 'GET' ? {} : { body: JSON.stringify(init.body ?? {}) }),
        signal: abort.signal,
      })
    } catch (e) {
      // Connected but never answered is the backend; not connected at all is the network.
      throw new Problem(timedOut ? 'backend-down' : 'offline', { cause: e })
    } finally {
      clearTimeout(timer)
    }
    if (response.status >= 500 || response.status === 429) throw new Problem('backend-down')
    return response
  }

  async function read<T>(response: Response, required: (keyof T & string)[]): Promise<T> {
    if (!response.ok) throw new Problem('backend-down')
    const body: unknown = await response.json().catch(() => undefined)
    if (typeof body !== 'object' || body === null) throw new Problem('backend-down')
    for (const key of required) {
      if (!(key in body)) throw new Problem('backend-down')
    }
    return body as T
  }

  // One refresh at a time: the refresh token is rotated on every use, so a second one sent with
  // the old token would be refused and sign the person out.
  let refreshing: Promise<Session> | undefined
  async function refresh(session: Session): Promise<Session> {
    const response = await request('/auth/passkey/refresh', {
      body: { refreshToken: session.refreshToken },
    })
    if (response.status === 401 || response.status === 403) {
      await store.clear()
      throw new Problem('signed-out')
    }
    const tokens = await read<Tokens>(response, ['accessToken', 'refreshToken'])
    // Read again: something else may have been saved while the request was out, or the person may
    // have signed out, which this must not undo.
    const latest = await store.load()
    if (latest === undefined) throw new Problem('signed-out')
    const next: Session = {
      ...latest,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    }
    await store.save(next)
    return next
  }

  async function authed(
    path: string,
    init: { method?: 'GET' | 'POST'; body?: unknown }
  ): Promise<Response> {
    if (refreshing !== undefined) await refreshing
    const session = await store.load()
    if (session === undefined) throw new Problem('signed-out')
    const first = await request(path, { ...init, token: session.accessToken })
    if (first.status !== 401) return first

    // Someone else's refresh may have finished while this request was out.
    const latest = await store.load()
    if (latest === undefined) throw new Problem('signed-out')
    let fresh = latest
    if (latest.accessToken === session.accessToken) {
      refreshing ??= refresh(latest).finally(() => {
        refreshing = undefined
      })
      fresh = await refreshing
    }
    const second = await request(path, { ...init, token: fresh.accessToken })
    if (second.status === 401) {
      await store.clear()
      throw new Problem('signed-out')
    }
    return second
  }

  return {
    async challenge() {
      const response = await request('/auth/passkey/challenge', {})
      return (await read<{ challenge: string }>(response, ['challenge'])).challenge
    },

    async register(credential) {
      const response = await request('/accounts', { body: { credential } })
      // 409 means an earlier try got through but its answer was lost: the account is there.
      if (response.ok || response.status === 409) return
      // No such route is the backend's fault, not the passkey's.
      throw new Problem(response.status === 404 ? 'backend-down' : 'rejected')
    },

    async verify(credential) {
      const response = await request('/auth/passkey/verify', { body: { credential } })
      if (response.status === 404) {
        // A missing route answers with a page; a missing account answers with JSON.
        const body: unknown = await response.json().catch(() => undefined)
        throw new Problem(body === undefined ? 'backend-down' : 'no-account')
      }
      if (response.status >= 400) throw new Problem('rejected')
      return read<Tokens>(response, ['accessToken', 'refreshToken'])
    },

    async revoke(refreshToken) {
      await request('/auth/passkey/revoke', { body: { refreshToken } })
    },

    async me() {
      return read<AccountSummary>(await authed('/accounts/me', { method: 'GET' }), ['accounts'])
    },

    async buildAddRecovery(credential) {
      const response = await authed('/accounts/build', {
        body: { action: 'add_signer', role: 'recovery', credential },
      })
      if (response.status === 409) return undefined
      return read<{ envelope: string; payload: string }>(response, ['envelope', 'payload'])
    },

    async submit(envelope, credential) {
      const response = await authed('/accounts/submit', { body: { envelope, credential } })
      if (!response.ok) throw new Problem(response.status === 404 ? 'backend-down' : 'rejected')
    },
  }
}
