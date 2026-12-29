import type { Person } from './people'

export interface Shelf {
  get: (key: string) => Promise<string | null>
  set: (key: string, value: string) => Promise<void>
  remove: (key: string) => Promise<void>
}

const key = (account: string) => `intent.people.${account.replace(/[^\w.-]/g, '_')}`

const ids = (saved: string | null): string[] => {
  const list: unknown = saved === null ? [] : JSON.parse(saved)
  return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []
}

/**
 * The people somebody has saved, on this phone. Each is kept apart, because the phone's secure
 * storage only takes small pieces, with a list of who there is.
 *
 * `undefined` when nothing was ever saved.
 */
export async function readPeople(shelf: Shelf, account: string): Promise<Person[] | undefined> {
  const list = await shelf.get(key(account))
  if (list === null) return undefined
  const found = await Promise.all(ids(list).map((id) => shelf.get(`${key(account)}.${id}`)))
  return found.flatMap((saved) => (saved === null ? [] : [JSON.parse(saved) as Person]))
}

/** Takes everybody off this phone, as if nothing was ever saved. */
export async function removePeople(shelf: Shelf, account: string): Promise<void> {
  const list = ids(await shelf.get(key(account)))
  for (const id of list) await shelf.remove(`${key(account)}.${id}`)
  await shelf.remove(key(account))
}

/** Writes what changed. A person is written before the list names them, and removed after. */
export async function writePeople(
  shelf: Shelf,
  account: string,
  before: readonly Person[],
  after: readonly Person[]
): Promise<void> {
  const place = (id: string) => `${key(account)}.${id}`
  for (const person of after) {
    if (!before.includes(person)) await shelf.set(place(person.id), JSON.stringify(person))
  }
  await shelf.set(key(account), JSON.stringify(after.map(({ id }) => id)))
  for (const { id } of before) {
    if (!after.some((person) => person.id === id)) await shelf.remove(place(id))
  }
}
