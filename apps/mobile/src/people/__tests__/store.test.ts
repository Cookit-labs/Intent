import { describe, expect, it } from 'vitest'

import type { Person } from '../people'
import { readPeople, removePeople, writePeople, type Shelf } from '../store'

function memory() {
  const saved = new Map<string, string>()
  const shelf: Shelf = {
    get: (key) => Promise.resolve(saved.get(key) ?? null),
    set: (key, value) => Promise.resolve(void saved.set(key, value)),
    remove: (key) => Promise.resolve(void saved.delete(key)),
  }
  return { saved, shelf }
}
const ada: Person = { id: 'a', name: 'Ada', wallets: ['ada.xlm'], banks: [] }
const obi: Person = { id: 'o', name: 'Obi', wallets: ['obi.xlm'], banks: [] }

describe('keeping people on the phone', () => {
  it('reads back what was written, and nothing before that', async () => {
    const { shelf } = memory()
    await expect(readPeople(shelf, 'C1')).resolves.toBeUndefined()
    await writePeople(shelf, 'C1', [], [ada, obi])
    await expect(readPeople(shelf, 'C1')).resolves.toEqual([ada, obi])
    await expect(readPeople(shelf, 'C2')).resolves.toBeUndefined()
  })

  it('leaves nothing behind for somebody removed', async () => {
    const { saved, shelf } = memory()
    await writePeople(shelf, 'C1', [], [ada, obi])
    await writePeople(shelf, 'C1', [ada, obi], [obi])
    await expect(readPeople(shelf, 'C1')).resolves.toEqual([obi])
    expect([...saved.values()].join()).not.toContain('Ada')
  })

  it('forgets everybody for one account only', async () => {
    const { saved, shelf } = memory()
    await writePeople(shelf, 'C1', [], [ada, obi])
    await writePeople(shelf, 'C2', [], [ada])
    await removePeople(shelf, 'C1')
    await expect(readPeople(shelf, 'C1')).resolves.toBeUndefined()
    await expect(readPeople(shelf, 'C2')).resolves.toEqual([ada])
    expect([...saved.keys()].filter((key) => key.includes('C1'))).toEqual([])
  })
})
