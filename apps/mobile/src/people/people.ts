import { cleanName } from '../account/wallet-name'

export interface SavedBank {
  code: string
  bank: string
  number: string
  /** The name the bank gave for the account. */
  holder: string
}

export interface Person {
  id: string
  name: string
  /** Addresses, or names such as `ada.xlm`. */
  wallets: string[]
  banks: SavedBank[]
}

/** Somewhere a person can be paid. */
export type Place = { kind: 'wallet'; to: string } | ({ kind: 'bank' } & SavedBank)

export const MAX_PERSON = 40
export const cleanPerson = (typed: string): string => cleanName(typed, MAX_PERSON)

const sameName = (a: string, b: string) =>
  cleanPerson(a).toLowerCase() === cleanPerson(b).toLowerCase()

/** Names can be typed in any case, addresses can't. */
const sameWallet = (a: string, b: string) =>
  a === b || (/[.*]/.test(a) && a.toLowerCase() === b.toLowerCase())

const isBank = (place: Pick<SavedBank, 'code' | 'number'>) => (bank: SavedBank) =>
  bank.code === place.code && bank.number === place.number

const has = (person: Person, place: Place): boolean =>
  place.kind === 'wallet'
    ? person.wallets.some((wallet) => sameWallet(wallet, place.to))
    : person.banks.some(isBank(place))

/** Who this place is saved under. */
export const ownerOf = (people: readonly Person[], place: Place): Person | undefined =>
  people.find((person) => has(person, place))

export const placesOf = (person: Person): Place[] => [
  ...person.wallets.map((to): Place => ({ kind: 'wallet', to })),
  ...person.banks.map((bank): Place => ({ kind: 'bank', ...bank })),
]

/** Who a name already belongs to, so saving adds to them rather than making a second one. */
export const named = (people: readonly Person[], name: string): Person | undefined =>
  people.find((person) => sameName(person.name, name))

/** Saves a place under a name. A place belongs to one person, so it leaves whoever had it. */
export function keep(
  people: readonly Person[],
  name: string,
  place: Place,
  newId: () => string
): Person[] {
  const clean = cleanPerson(name)
  if (clean === '') return [...people]
  const owner = ownerOf(people, place)
  if (owner !== undefined && sameName(owner.name, clean)) return [...people]
  const others = owner === undefined ? [...people] : without(people, owner.id, place)
  const known = named(others, clean) ?? { id: newId(), name: clean, wallets: [], banks: [] }
  const next: Person =
    place.kind === 'wallet'
      ? { ...known, wallets: [...known.wallets, place.to] }
      : {
          ...known,
          banks: [
            ...known.banks,
            { code: place.code, bank: place.bank, number: place.number, holder: place.holder },
          ],
        }
  return others.some(({ id }) => id === next.id)
    ? others.map((person) => (person.id === next.id ? next : person))
    : [...others, next]
}

/** Takes one place away, and the person with it when it was their last. */
export function without(people: readonly Person[], id: string, place: Place): Person[] {
  return people
    .map((person) => {
      if (person.id !== id) return person
      return place.kind === 'wallet'
        ? { ...person, wallets: person.wallets.filter((wallet) => !sameWallet(wallet, place.to)) }
        : { ...person, banks: person.banks.filter((bank) => !isBank(place)(bank)) }
    })
    .filter((person) => person.wallets.length + person.banks.length > 0)
}

export function rename(people: readonly Person[], id: string, name: string): Person[] {
  const clean = cleanPerson(name)
  return people.map((person) =>
    person.id === id && clean !== '' ? { ...person, name: clean } : person
  )
}

const FAMILY = [
  'mom mum mommy mummy mama mamma mam momma mumsy mother maman maami',
  'dad daddy papa father pop pops',
  'brother bro',
  'sister sis',
  'grandma granny grandmother nana',
  'grandpa grandfather granddad',
  'wife wifey',
  'husband hubby',
  'auntie aunty aunt',
].map((words) => words.split(' '))

/** Said around a name, and never what tells two people apart. */
const SMALL = new Set('my the a an to in of for at from and'.split(' '))

function wordsOf(name: string): string[] {
  const words = name
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019]s\b/g, '')
    .replace(/['\u2019]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
  const telling = words.filter((word) => !SMALL.has(word))
  return telling.length > 0 ? telling : words
}

/** Whether one slip of the finger turns one word into the other. */
function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i += 1
  if (a.length !== b.length) {
    const [long, short] = a.length > b.length ? [a, b] : [b, a]
    return long.slice(i + 1) === short.slice(i)
  }
  if (a.slice(i + 1) === b.slice(i + 1)) return true
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
}

function alike(said: string, saved: string): boolean {
  if (said === saved) return true
  const family = FAMILY.find((words) => words.includes(said))
  // "mom" is near "tom" and "mam" is near "sam": a family word only means that family.
  if (family !== undefined) return family.includes(saved)
  if (FAMILY.some((words) => words.includes(saved))) return false
  if (said.length >= 3 && saved.startsWith(said)) return true
  return said.length >= 4 && saved.length >= 4 && oneSlip(said, saved)
}

/**
 * Everyone a spoken name could mean, the closest first. Loose on purpose: the person always picks,
 * and nothing is paid from a match alone.
 */
export function matching(people: readonly Person[], said: string): Person[] {
  const asked = wordsOf(said)
  if (asked.length === 0) return []
  const extra = (person: Person) =>
    wordsOf(person.name).filter((word) => !asked.includes(word)).length
  return people
    .filter((person) => {
      const saved = wordsOf(person.name)
      return asked.every((word) => saved.some((other) => alike(word, other)))
    })
    .sort((a, b) => extra(a) - extra(b))
}
