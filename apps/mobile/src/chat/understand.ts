import { parseAmount } from '../money/amount'
import type { MoneyApi } from '../money/api'
import { recipientKind } from '../money/recipient'
import { matching, type Person } from '../people/people'

import { isAddress, readPay, type Pay } from './pay'

export interface Turn {
  role: 'user' | 'assistant'
  content: string
}

/** What to do about a message. */
export type Answer =
  | { kind: 'say'; text: string; asked?: boolean }
  | { kind: 'balance' }
  | { kind: 'send'; asset: string; amount: string; to: string }
  | { kind: 'offramp'; amount?: string }
  | { kind: 'pay'; pay: Pay; people: Person[] }
  | { kind: 'race'; body: Record<string, unknown> }

const EXAMPLE = '"Swap 50 XLM to USDC"'
const HELP = `I can swap a token to USDC, send money to someone, off-ramp USDC to a Nigerian bank, or tell you your balance. Try ${EXAMPLE}.`
const UNREAD = "I can't read that right now. Please try again in a moment."
const NOT_YET = `I can't do that from the phone yet. ${HELP}`

const SEND =
  /^\s*(?:please\s+)?(?:send|pay|transfer)\s+(\d[\d,]*(?:\.\d+)?)\s*([a-z]{2,12})\s+to\s+(\S+?)[.,;!]?\s*$/i
const OFFRAMP = /\b(?:off-?ramp|cash\s*out|to\s+my\s+bank)\b/i
const NAIRA = /₦|\b(?:naira|ngn)\b/i
/** An order, not a question about how off-ramps work. */
const ORDER = /^\s*(?:please\s+)?(?:off-?ramp|cash\s*out|withdraw|send|move)\b/i
const TRADE = /\b(?:swap|buy|sell|convert|trade|exchange)\b/i

function plain(typed: string): string | undefined {
  return parseAmount(typed.replace(/,(?=\d{3}\b)/g, ''))
}

/**
 * Payments and off-ramps said plainly are read here, from the person's own words, as the web chat
 * does. So no model ever supplies who gets paid or how much.
 */
export function readLocally(text: string, people: readonly Person[] = []): Answer | undefined {
  const send = SEND.exec(text)
  if (send !== null) {
    const amount = plain(send[1] ?? '')
    const to = send[3] ?? ''
    if (amount !== undefined && recipientKind(to) !== undefined) {
      return { kind: 'send', asset: (send[2] ?? '').toUpperCase(), amount, to }
    }
  }
  const pay = readPay(text)
  if (pay !== undefined && !isAddress(pay.who)) {
    const found = matching(people, pay.who)
    // Without an amount or somebody saved, it may not have been about a person at all.
    if (found.length > 0 || (pay.amount !== undefined && !OFFRAMP.test(text))) {
      return { kind: 'pay', pay, people: found }
    }
  }
  if (pay?.amount !== undefined && pay.into === 'wallet' && recipientKind(pay.who) !== undefined) {
    return { kind: 'send', asset: pay.unit, amount: pay.amount, to: pay.who }
  }
  if (OFFRAMP.test(text) && ORDER.test(text) && !TRADE.test(text)) {
    // Only an amount of USDC: naira or another token would be the wrong number in the form.
    const typed =
      /(\d[\d,]*(?:\.\d+)?)\s*(?:usdc|dollars?)\b/i.exec(text) ??
      /\$\s*(\d[\d,]*(?:\.\d+)?)/.exec(text)
    const amount = plain(typed?.[1] ?? '')
    return { kind: 'offramp', ...(amount === undefined ? {} : { amount }) }
  }
  return undefined
}

const string = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined

/** Models sometimes copy the web app's older wording. */
const worded = (text: string): string => text.replace(/cash(?:ing)?[ -]?out/gi, 'off-ramp')

export async function understand(
  api: Pick<MoneyApi, 'read'>,
  turns: Turn[],
  history: Turn[],
  account: string | undefined,
  people: readonly Person[] = []
): Promise<Answer> {
  const latest = turns[turns.length - 1]?.content ?? ''
  const local = readLocally(latest, people)
  if (local !== undefined) return local

  const answer = await api.read({
    chain: 'stellar',
    turns: turns.slice(-12).map((t) => ({ ...t, content: t.content.slice(0, 500) })),
    ...(history.length === 0
      ? {}
      : { history: history.slice(-8).map((t) => ({ ...t, content: t.content.slice(0, 700) })) }),
  })
  const reply = string(answer['reply'])
  switch (answer['outcome']) {
    case 'ask':
      return { kind: 'say', text: worded(string(answer['question']) ?? UNREAD), asked: true }
    case 'balance':
      return { kind: 'balance' }
    case 'help':
      return { kind: 'say', text: worded(reply ?? HELP) }
    case 'out_of_scope':
      return { kind: 'say', text: `That's outside what Intent does. ${HELP}` }
    case 'unclear':
      return { kind: 'say', text: worded(reply ?? `I didn't get that. Try ${EXAMPLE}.`) }
    case 'yields':
      return { kind: 'say', text: NOT_YET }
    case 'act':
      return act(answer, turns, account)
    default:
      if (answer['reason'] === 'unknown_token') {
        return {
          kind: 'say',
          text: "I can't confirm that token is the real one, so I won't trade it. Which token do you mean?",
        }
      }
      return { kind: 'say', text: UNREAD }
  }
}

function act(read: Record<string, unknown>, turns: Turn[], account: string | undefined): Answer {
  const { action, tokenIn, tokenOut, amountUsd: amount, amountIsUsd, amountOf, style } = read
  if (action === 'offramp') {
    // The form is in USDC, so a number of naira or of another token would be the wrong amount.
    const inUsdc = tokenIn === 'USDC' && !NAIRA.test(turns.map((t) => t.content).join(' '))
    const usdc =
      inUsdc && read['amountStated'] === true && typeof amount === 'number'
        ? parseAmount(String(amount))
        : undefined
    return { kind: 'offramp', ...(usdc === undefined ? {} : { amount: usdc }) }
  }
  if (action !== 'swap' || (style !== undefined && style !== 'market')) {
    return { kind: 'say', text: NOT_YET }
  }
  // Two steps in one message. Doing only the first without saying so would be wrong.
  if (read['followOn'] !== null && read['followOn'] !== undefined) {
    return {
      kind: 'say',
      text: 'I do one thing at a time on the phone. Ask for the swap first, then the next step once it is done.',
    }
  }
  if (typeof amount !== 'number' || amount <= 0 || read['amountStated'] !== true) {
    return { kind: 'say', text: 'How much would you like to swap?', asked: true }
  }
  const text = string(read['instruction']) ?? turns[turns.length - 1]?.content ?? ''
  return {
    kind: 'race',
    body: {
      chain: 'stellar',
      text,
      reading: {
        tokenIn,
        tokenOut,
        amount,
        amountIsUsd: amountIsUsd === true,
        ...(amountOf === undefined ? {} : { amountOf }),
        style: 'market',
      },
      ...(account === undefined ? {} : { account }),
    },
  }
}
