import { randomUUID } from 'expo-crypto'
import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store'
import { useCallback, useEffect, useSyncExternalStore } from 'react'

import { useAccount } from '../account/AccountProvider'
import { PREVIEW } from '../preview'
import { SAMPLE_PEOPLE } from '../preview/account'

import { keep, type Person, type Place } from './people'
import { readPeople, removePeople, writePeople } from './store'

const shelf = { get: getItemAsync, set: setItemAsync, remove: deleteItemAsync }
const NOBODY: Person[] = []

const known = new Map<string, Person[]>()
const reading = new Set<string>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
function learn(account: string, people: Person[]) {
  known.set(account, people)
  listeners.forEach((listener) => listener())
}

/** One write at a time, so two quick changes can't leave half of each. */
let writing: Promise<unknown> = Promise.resolve()

/** Forgets everybody this account has saved, once anything still being written is done. */
export function forgetPeople(account: string): Promise<void> {
  const done = writing
    .then(() => removePeople(shelf, account))
    .then(() => void known.delete(account))
    .catch(() => undefined)
  writing = done
  return done
}

/** The people this account has saved on this phone, and a way to change them. */
export function usePeople() {
  const { session } = useAccount()
  const account = session?.address
  const people = useSyncExternalStore(subscribe, () =>
    account === undefined ? undefined : known.get(account)
  )
  useEffect(() => {
    if (account === undefined || known.has(account) || reading.has(account)) return
    reading.add(account)
    readPeople(shelf, account)
      .then(async (saved) => {
        if (saved === undefined && PREVIEW) await writePeople(shelf, account, [], SAMPLE_PEOPLE)
        learn(account, saved ?? (PREVIEW ? SAMPLE_PEOPLE : []))
      })
      // Left unread, so nothing is written over what may still be there.
      .catch(() => undefined)
      .finally(() => reading.delete(account))
  }, [account])

  const change = useCallback(
    (next: (people: Person[]) => Person[]) => {
      const before = account === undefined ? undefined : known.get(account)
      if (account === undefined || before === undefined) return
      const after = next(before)
      learn(account, after)
      writing = writing
        .then(() => writePeople(shelf, account, before, after))
        .catch(() => undefined)
    },
    [account]
  )
  const add = useCallback(
    (name: string, place: Place) =>
      change((all) => keep(all, name, place, () => randomUUID().slice(0, 8))),
    [change]
  )
  return { people: people ?? NOBODY, ready: people !== undefined, change, add }
}
