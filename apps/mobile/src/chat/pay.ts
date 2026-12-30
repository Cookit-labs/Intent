import { coins, naira, parseAmount } from '../money/amount'
import { recipientKind } from '../money/recipient'
import { matching, MAX_PERSON, placesOf, type Person, type Place } from '../people/people'

/** A payment to somebody by name, as it was said. */
export interface Pay {
  /** The name as said, such as "my mom". */
  who: string
  amount?: string
  /** What the amount counts: NGN, or a coin such as USDC. */
  unit: string
  /** Where it should land: a bank when naira was asked for, or else a wallet. */
  into: Place['kind']
}

const START =
  /^\s*(?:(?:please|pls|hey|hi|hello|intent|can you|could you|i want to|i need to|i would like to|i'd like to|help me)[\s,]+)*(send|pay|transfer|give|wire|off-?ramp)\s+([^]+?)[\s.!?]*$/i
const MONEY =
  /(?:([$₦])\s*|\b(ngn|usd)\s*)?(\d[\d,]*(?:\.\d+)?)(k)?(?![\w.,]*\d)\s*(?:(usdc|dollars?|bucks|usd|naira|ngn|xlm|lumens?)\b)?/i
/** A coin the list above doesn't know, such as "25 AQUA to Ada". */
const OTHER_COIN = /^\s*([a-z]{2,12})\s+to\s/i
const NOT_COINS = /^(?:worth|equivalent|of|in|into|as|over|back)$/i
const NAIRA = /₦|\b(?:naira|ngn)\b/i
const TO_BANK = /\bbank\b/i
/** More than one step, or not a payment to a person at all. */
const MORE = /\b(?:swap|buy|sell|convert|trade|exchange|then)\b/i
const NOBODY =
  /^(?:(?:my|the|a|an|this|that)\s+)?(?:bank|account|wallet|card|address|me|myself|him|her|them|it|someone|somebody|anyone|you)\b/i
const TAILS = [
  /[\s,]+(?:please|pls|now|today|for me|thanks|thank you)$/i,
  /\s+(?:(?:equivalent|worth)\s+)?(?:in|as|into|of|using|with)\s+(?:naira|ngn|usdc|dollars?|cash|xlm)$/i,
  /(?:['’]s)?\s+(?:naira\s+)?(?:bank(?:\s+account)?|account|wallet(?:\s+address)?|address)$/i,
  /(?:['’]s|[\s.,!?#]+)$/i,
]

function tidy(name: string): string {
  let now = name.trim()
  for (let before = ''; before !== now; ) {
    before = now
    for (const tail of TAILS) now = now.replace(tail, '').trim()
  }
  return now
}

function amountOf(found: RegExpExecArray): string | undefined {
  const typed = found[3] ?? ''
  // "1,00" could be one or a hundred.
  if (typed.includes(',') && !/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(typed)) return undefined
  const plain = parseAmount(typed.replace(/,/g, ''))
  if (plain === undefined || found[4] === undefined) return plain
  return parseAmount(String(Math.round(Number(plain) * 1000)))
}

function unitOf(found: RegExpExecArray): string | undefined {
  const said = (found[1] ?? found[2] ?? found[5])?.toLowerCase()
  if (said === undefined) return undefined
  if (/^(?:₦|naira|ngn)$/.test(said)) return 'NGN'
  return /^(?:xlm|lumens?)$/.test(said) ? 'XLM' : 'USDC'
}

/**
 * "Send $25 in naira to my mom", read from the person's own words on the phone, so no model ever
 * chooses who gets paid or how much. Anything it isn't sure of is left alone.
 */
export function readPay(text: string): Pay | undefined {
  const start = START.exec(text.replace(/’/g, "'"))
  if (start === null || MORE.test(text)) return undefined
  const said = start[2] ?? ''
  const found = MONEY.exec(said)
  let before = said
  let after = ''
  let unit: string | undefined
  let amount: string | undefined
  if (found !== null) {
    before = said.slice(0, found.index)
    after = said.slice(found.index + found[0].length)
    amount = amountOf(found)
    unit = unitOf(found)
    // Two numbers, or one that can't be read: better asked than guessed.
    if (amount === undefined || /\d/.test(before + after)) return undefined
    const other = OTHER_COIN.exec(after)?.[1]
    if (unit === undefined && other !== undefined && !NOT_COINS.test(other)) {
      unit = other.toUpperCase()
    }
  }
  const named = /(?:^|\s)to\s+([^]+)$/i.exec(after) ?? /(?:^|\s)to\s+([^]+)$/i.exec(before)
  const theirs = named !== null && /^(?:his|her|their)\s/i.test(named[1] ?? '')
  const called = named !== null && !theirs ? (named[1] ?? '') : found === null ? '' : before
  if (NOBODY.test(called.trim())) return undefined
  const who = tidy(called)
  if (who === '' || who.length > MAX_PERSON || !/\p{L}/u.test(who)) return undefined
  const into =
    NAIRA.test(text) || TO_BANK.test(text) || /^off/i.test(start[1] ?? '') ? 'bank' : 'wallet'
  return {
    who,
    ...(amount === undefined ? {} : { amount }),
    // A bare number with naira said somewhere, such as "send mom 20,000 in naira", is naira.
    unit: unit ?? (NAIRA.test(text) ? 'NGN' : 'USDC'),
    into,
  }
}

export interface Option {
  person: Person
  place: Place
}

/** Where each person can be paid: the kind that was asked for, or what they have instead. */
export function optionsFor(pay: Pay, people: readonly Person[]): Option[] {
  return people.flatMap((person) => {
    const places = placesOf(person)
    const wanted = places.filter(({ kind }) => kind === pay.into)
    return (wanted.length > 0 ? wanted : places).map((place) => ({ person, place }))
  })
}

const NOUN = { wallet: 'wallet address', bank: 'bank account' } as const
const many = (kind: Place['kind'], count: number) =>
  count === 1
    ? `a ${NOUN[kind]}`
    : `${count} ${kind === 'wallet' ? 'wallet addresses' : 'bank accounts'}`

/** What Intent says above the choices. Always a question: a name alone never sends anything. */
export function askWhich(pay: Pay, people: readonly Person[]): string {
  const [first] = people
  if (first === undefined) {
    return `I don't have anyone saved as "${pay.who}". Enter their ${NOUN[pay.into]}, and you can save it for next time.`
  }
  const options = optionsFor(pay, people)
  const other = pay.into === 'wallet' ? 'bank' : 'wallet'
  const without = people.filter(
    (person) => !placesOf(person).some(({ kind }) => kind === pay.into)
  ).length
  if (people.length > 1) {
    const some =
      without === 0
        ? ''
        : without === people.length
          ? ` None of them has a ${NOUN[pay.into]} saved, so here is what they have.`
          : ` Anyone without a ${NOUN[pay.into]} shows what they have instead.`
    return `${people.length} people you saved match "${pay.who}".${some} Which one do you mean?`
  }
  if (without === 1) {
    const which = options.length === 1 ? 'Do you want to use it?' : 'Which one do you want to use?'
    return `${first.name} has no ${NOUN[pay.into]} saved, but there ${options.length === 1 ? 'is' : 'are'} ${many(other, options.length)}. ${which}`
  }
  return options.length === 1
    ? `This ${NOUN[pay.into]} is saved under ${first.name}. Do you want to use it, or another one?`
    : `${first.name} has ${many(pay.into, options.length)} saved. Which one do you want to use?`
}

/** A payment still being settled: who it could be for, and maybe no amount yet. */
export interface Pending {
  pay: Pay
  people: Person[]
}

const YES = /^\s*(?:yes|yeah|yep|yh|ok|okay|sure|correct|use it|use that|that one|go ahead)\b/i
const NO = /^\s*(?:no|nope|nah|another|a different|different|other|cancel|stop|never ?mind)\b/i

export type Reply =
  | { kind: 'open'; option: Option }
  | { kind: 'none' }
  | { kind: 'narrowed'; pending: Pending }

/** An answer to Intent's question, or `undefined` when it is a new message altogether. */
export function readReply({ pay, people }: Pending, text: string): Reply | undefined {
  if (NO.test(text)) return { kind: 'none' }
  if (pay.amount === undefined) {
    const found = MONEY.exec(text)
    if (found === null) return undefined
    const rest = text.replace(found[0], ' ')
    if (
      /\d/.test(rest) ||
      !/^(?:\s|in|of|to|worth|equivalent|naira|please|just|[.,!])*$/i.test(rest)
    ) {
      return undefined
    }
    const amount = amountOf(found)
    if (amount === undefined) return undefined
    const naira = NAIRA.test(text)
    // "20,000" to a bank could be either, so it is only taken with its unit.
    const unit = unitOf(found) ?? (naira ? 'NGN' : pay.into === 'bank' ? undefined : 'USDC')
    if (unit === undefined) return undefined
    return { kind: 'narrowed', pending: { pay: { ...pay, amount, unit }, people } }
  }
  const options = optionsFor(pay, people)
  const [only] = options
  if (only !== undefined && options.length === 1 && YES.test(text))
    return { kind: 'open', option: only }
  const fewer = matching(people, tidy(text.replace(/\b(?:use|one)\b/gi, ' ')))
  return fewer.length > 0 ? { kind: 'narrowed', pending: { pay, people: fewer } } : undefined
}

/** Whether a name was really an address, which is read elsewhere. */
export const isAddress = (who: string) => recipientKind(who) !== undefined || /^\S{30,}$/.test(who)

/** The same payment in coins, and what to say about it. `rate` is naira for a dollar. */
export function priced(
  pay: Pay,
  options: readonly Option[],
  rate: number | undefined
): { asset: string; amount: string | undefined; note: string | undefined } {
  const { amount, unit } = pay
  const toBank =
    options.length === 0 ? pay.into === 'bank' : options.some((o) => o.place.kind === 'bank')
  if (unit === 'NGN') {
    if (amount === undefined || rate === undefined || rate <= 0) {
      const note = "I can't read today's rate, so you enter the amount in USDC next."
      return { asset: 'USDC', amount: undefined, note }
    }
    // Up to the cent, so they don't get less than was asked for.
    const usdc = parseAmount((Math.ceil((Number(amount) / rate) * 100) / 100).toFixed(2))
    const note = usdc && `${naira(amount)} is about ${coins(usdc, 'USDC')} today.`
    return { asset: 'USDC', amount: usdc, note }
  }
  if (!toBank) return { asset: unit, amount, note: undefined }
  if (unit !== 'USDC') {
    return { asset: unit, amount, note: 'Banks are paid from USDC, so you enter that amount next.' }
  }
  const note =
    amount === undefined || rate === undefined
      ? undefined
      : `${coins(amount, 'USDC')} is about ${naira(Number(amount) * rate)} today.`
  return { asset: unit, amount, note }
}
