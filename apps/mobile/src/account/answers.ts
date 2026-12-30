import { Problem } from './errors'

/** The submit answers that don't say whether the payment went through. */
const NO_VERDICT = ['unconfirmed', 'network_error']

/** The backend's sentence for a person, if it gave one. A bare code like `no_route` is not one. */
export function reasonIn(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const { message, error } = body as { message?: unknown; error?: unknown }
  const text = [message, error].find((t) => typeof t === 'string' && t.trim().includes(' '))
  if (typeof text !== 'string') return undefined
  const said = text
    .trim()
    .replace(/cash(?:ing)?[ -]?out/gi, (match) => (/^C/.test(match) ? 'Off-ramp' : 'off-ramp'))
  // A name or address at the start stays as it was typed.
  const sentence = /^[a-z]+ /.test(said) ? said.charAt(0).toUpperCase() + said.slice(1) : said
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`
}

/** Throws unless a submit went through. It can answer 200 and still say it didn't. */
export function checkDone(body: unknown): void {
  const { ok, reason } = (body ?? {}) as { ok?: unknown; reason?: unknown }
  if (ok !== false) return
  if (NO_VERDICT.includes(String(reason))) throw new Problem('unsure')
  throw new Problem('refused', said(body))
}

/** The backend's own sentence as a `Problem`'s message, or nothing to keep ours. */
export function said(body: unknown): { message?: string } {
  const message = reasonIn(body)
  return message === undefined ? {} : { message }
}
