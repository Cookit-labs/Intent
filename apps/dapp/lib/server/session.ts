import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Signed session values for the access gate.
 *
 * Deliberately not a JWT: the payload is an email and an expiry, and a JWT
 * library would add algorithm negotiation — the source of the `alg: none` class
 * of bugs — for no benefit at this size. HMAC-SHA256 over a compact string is
 * the whole requirement.
 *
 * Kept free of `next/headers` so it can be unit-tested and used from middleware,
 * which runs on the edge runtime.
 */
export { SESSION_COOKIE, SESSION_TTL_SECONDS } from './session-constants'

import { SESSION_COOKIE as COOKIE, SESSION_TTL_SECONDS as TTL } from './session-constants'

export interface SessionPayload {
  email: string
  /** Unix seconds. */
  exp: number
}

function getSecret(): string {
  const secret = process.env['AUTH_SECRET']
  if (secret === undefined || secret.length < 32) {
    throw new Error('AUTH_SECRET must be set to at least 32 characters')
  }
  return secret
}

function sign(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url')
}

export function createSession(email: string, now = Date.now()): string {
  const payload: SessionPayload = {
    email,
    exp: Math.floor(now / 1000) + TTL,
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${encoded}.${sign(encoded, getSecret())}`
}

/**
 * Returns the payload only for a token whose signature verifies and whose
 * expiry is in the future. Any malformed input returns undefined rather than
 * throwing, because this runs on attacker-controlled cookie values.
 */
export function readSession(
  token: string | undefined,
  now = Date.now()
): SessionPayload | undefined {
  if (token === undefined || token === '') return undefined
  const payload = verified(token) as SessionPayload | null | undefined
  if (typeof payload?.email !== 'string' || typeof payload.exp !== 'number') return undefined
  if (payload.exp * 1000 <= now) return undefined
  return payload
}

/** What a token says, if this deployment signed it. Never throws on a malformed one. */
function verified(token: string): unknown {
  const parts = token.split('.')
  if (parts.length !== 2) return undefined
  const [encoded, signature] = parts as [string, string]

  const expected = sign(encoded, getSecret())
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return undefined

  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString())
  } catch {
    return undefined
  }
}

/**
 * The session carried by a request's Cookie header, if any.
 *
 * Reads the header directly rather than through `next/headers`, so a route
 * handler that uses it can be called in a unit test with a plain `Request`.
 * Same rules as `readSession`: malformed input is undefined, never a throw.
 */
export function readSessionFromRequest(
  request: Request,
  now = Date.now()
): SessionPayload | undefined {
  const header = request.headers.get('cookie')
  if (header === null) return undefined

  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() !== COOKIE) continue
    try {
      return readSession(decodeURIComponent(part.slice(eq + 1).trim()), now)
    } catch {
      return undefined
    }
  }
  return undefined
}

/** A phone's access token lives this long. It gets a new one with its refresh token. */
export const ACCESS_TTL_SECONDS = 15 * 60

/** Who a phone's request is from. There is no email: the passkey is the identity. */
export interface AccessPayload {
  userId: string
  /** Unix seconds. */
  exp: number
}

export function createAccessToken(userId: string, now = Date.now()): string {
  const payload = { kind: 'access', userId, exp: Math.floor(now / 1000) + ACCESS_TTL_SECONDS }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${encoded}.${sign(encoded, getSecret())}`
}

/**
 * The person behind `Authorization: Bearer …`, if any. An email session is not
 * one, and `readSession` refuses this token in turn because it has no email.
 */
export function readAccessFromRequest(
  request: Request,
  now = Date.now()
): AccessPayload | undefined {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  if (token === undefined) return undefined
  const payload = verified(token) as
    | { kind?: unknown; userId?: unknown; exp?: unknown }
    | null
    | undefined
  if (payload?.kind !== 'access') return undefined
  if (typeof payload.userId !== 'string' || typeof payload.exp !== 'number') return undefined
  if (payload.exp * 1000 <= now) return undefined
  return { userId: payload.userId, exp: payload.exp }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  maxAge: TTL,
  // Secure is omitted in dev because localhost is plain HTTP and the browser
  // would silently drop the cookie, making the gate impossible to test.
  secure: process.env.NODE_ENV === 'production',
} as const
