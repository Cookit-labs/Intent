import { checkDone, said } from './answers'
import { Problem } from './errors'
import type { KeyChange } from './recovery'
import type {
  AccountSummary,
  Assertion,
  Registration,
  Session,
  SessionStore,
  Tokens,
} from './types'

/*
 * The account and sign-in routes. Everything to do with money is in `src/money/api.ts`. These come
 * from Cookit-labs/Intent#204 (accounts) and #206 (sign-in), which are not merged yet, so names and
 * shapes they leave open are chosen here:
 *
 *   POST /auth/passkey/challenge  {}                         -> { challenge }
 *   POST /auth/passkey/verify     { credential }             -> { accessToken, refreshToken }
 *   POST /auth/passkey/refresh    { refreshToken }           -> { accessToken, refreshToken }
 *   POST /auth/passkey/revoke     { refreshToken }           -> anything
 *   POST /accounts                { credential }             -> anything (409: already registered)
 *   POST /accounts/delete         { credential, leavingUsd } -> anything (409: it holds more than that)
 *   GET  /accounts/me                                        -> { accounts, balanceUsd?, coins?, recoveryDevices?,
 *                                                                 recoveryKeys?, recovery? }
 *   POST /accounts/build          a `KeyChange`              -> { envelope, payload }
 *   POST /accounts/submit         { envelope, credential }   -> anything
 *   POST /recovery/email/code     { email? }                 -> { codeId } (not built yet)
 *
 * The recovery routes follow the two-key design and are not built yet. There a payment and a key
 * change also need the phone key's signature, which this app can't make until it runs in a build of
 * its own.
 */

const TIMEOUT_MS = 15_000

export interface CallInit {
  method?: 'GET' | 'POST'
  body?: unknown
  headers?: Record<string, string>
  /** How long to wait for an answer to start. */
  timeoutMs?: number
  /** Stops the request, and a body still being read, from outside. */
  signal?: AbortSignal
}

/** A request as the signed-in person. It never goes out without their token. */
export type Call = (path: string, init?: CallInit) => Promise<Response>

export interface Api {
  call: Call
  challenge(): Promise<string>
  register(credential: Registration): Promise<void>
  verify(credential: Assertion): Promise<Tokens>
  revoke(refreshToken: string): Promise<void>
  me(): Promise<AccountSummary>
  /** `undefined` when the account already has this recovery passkey. */
  buildAddRecovery(
    credential: Registration
  ): Promise<{ envelope: string; payload: string } | undefined>
  /** Emails a code to a new address, or without one to the address the account already has. */
  sendRecoveryCode(email?: string): Promise<string>
  /** `undefined` when the account already has this recovery key. */
  buildRecovery(change: KeyChange): Promise<{ envelope: string; payload: string } | undefined>
  submit(envelope: string, credential: Assertion): Promise<void>
  /**
   * Erases the account and its personal data. `credential` signs a fresh challenge, and
   * `leavingUsd` is what the person agreed to leave in it.
   */
  deleteAccount(credential: Assertion, leavingUsd: string): Promise<void>
}

export interface ApiOptions {
  baseUrl: string
  store: SessionStore
  fetch?: typeof fetch
  timeoutMs?: number
  /** The Stellar network to use, on a backend that serves more than one. */
  network?: string
  /** Called when the backend ends the session, whichever request found out. */
  onSignedOut?: () => void
}

export function createApi({
  baseUrl,
  store,
  fetch: send = fetch,
  timeoutMs = TIMEOUT_MS,
  network,
  onSignedOut,
}: ApiOptions): Api {
  async function request(path: string, init: CallInit & { token?: string }): Promise<Response> {
    const abort = new AbortController()
    const stop = () => abort.abort()
    if (init.signal?.aborted === true) stop()
    init.signal?.addEventListener('abort', stop)
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      abort.abort()
    }, init.timeoutMs ?? timeoutMs)

    let response: Response
    try {
      response = await send(`${baseUrl}${path}`, {
        method: init.method ?? 'POST',
        headers: {
          accept: 'application/json',
          ...init.headers,
          ...(network === undefined ? {} : { 'x-intent-network': network }),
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

  /** What to approve for a change to the keys. A 4xx here says why it can't be made. */
  async function prepared(response: Response) {
    if (response.status >= 400 && response.status !== 404) {
      throw new Problem('refused', said(await response.json().catch(() => undefined)))
    }
    return read<{ envelope: string; payload: string }>(response, ['envelope', 'payload'])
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
      onSignedOut?.()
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

  async function authed(path: string, init: CallInit = {}): Promise<Response> {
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
      onSignedOut?.()
      throw new Problem('signed-out')
    }
    return second
  }

  return {
    call: authed,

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
      return prepared(response)
    },

    async sendRecoveryCode(email) {
      const response = await authed('/recovery/email/code', {
        body: email === undefined ? {} : { email },
      })
      return (await read<{ codeId: string }>(response, ['codeId'])).codeId
    },

    async buildRecovery(change) {
      const response = await authed('/accounts/build', { body: change })
      if (response.status === 409) return undefined
      if (response.status === 403) throw new Problem('wrong-code')
      return prepared(response)
    },

    async submit(envelope, credential) {
      const response = await authed('/accounts/submit', { body: { envelope, credential } })
      const body: unknown = await response.json().catch(() => undefined)
      if (!response.ok) {
        throw new Problem(response.status === 404 ? 'backend-down' : 'rejected', said(body))
      }
      checkDone(body)
    },

    async deleteAccount(credential, leavingUsd) {
      const response = await authed('/accounts/delete', { body: { credential, leavingUsd } })
      // 409: it holds more than they agreed to leave, and the answer says so.
      if (response.status === 409) {
        throw new Problem('refused', said(await response.json().catch(() => undefined)))
      }
      if (!response.ok) throw new Problem(response.status === 404 ? 'backend-down' : 'rejected')
    },
  }
}
