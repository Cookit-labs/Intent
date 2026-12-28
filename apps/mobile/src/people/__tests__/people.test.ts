import { describe, expect, it } from 'vitest'

import { keep, matching, ownerOf, rename, without, type Person, type Place } from '../people'

const bank = (number: string): Place => ({
  kind: 'bank',
  code: '058',
  bank: 'Guaranty Trust Bank',
  number,
  holder: 'ADA OBI',
})
const wallet = (to: string): Place => ({ kind: 'wallet', to })
let next = 0
const id = () => `p${(next += 1)}`
const called = (...names: string[]): Person[] =>
  names.map((name) => ({ id: name, name, wallets: [`${name.length}.xlm`], banks: [] }))
const find = (people: Person[], said: string) => matching(people, said).map(({ name }) => name)

describe('saved people', () => {
  it('adds to somebody already saved, whatever the case', () => {
    let people = keep([], 'Mom', wallet('mom.xlm'), id)
    people = keep(people, ' mom ', bank('0123456789'), id)
    expect(people).toHaveLength(1)
    expect(people[0]).toMatchObject({ name: 'Mom', wallets: ['mom.xlm'] })
    expect(people[0]?.banks).toHaveLength(1)
  })

  it('keeps a place under one person only', () => {
    const people = keep(keep([], 'Ada', wallet('ada.xlm'), id), 'Obi', wallet('ADA.xlm'), id)
    expect(people.map(({ name }) => name)).toEqual(['Obi'])
    expect(ownerOf(people, wallet('ada.xlm'))?.name).toBe('Obi')
  })

  it('does not treat two addresses that differ in case as one', () => {
    const people = keep([], 'Ada', wallet('GABC'), id)
    expect(ownerOf(people, wallet('gabc'))).toBeUndefined()
  })

  it('saves nothing without a name, and forgets somebody with nothing left', () => {
    expect(keep([], '  ', wallet('ada.xlm'), id)).toEqual([])
    const people = keep([], 'Ada', bank('0123456789'), id)
    expect(without(people, people[0]?.id ?? '', bank('0123456789'))).toEqual([])
  })

  it('renames, but never to nothing', () => {
    const people = called('Ada')
    expect(rename(people, 'Ada', 'Ada O')[0]?.name).toBe('Ada O')
    expect(rename(people, 'Ada', ' ')[0]?.name).toBe('Ada')
  })
})

describe('finding somebody by name', () => {
  const moms = called('My mom ❤️', 'Mommy in France', 'Nigerian Mum', 'Tom', 'Sam', 'Dio')

  it.each(['mom', 'mum', 'mommy', 'my mummy', 'Mama', 'MOTHER', 'my mom ❤️'])(
    'finds every mom for "%s", and nobody else',
    (said) => {
      expect(find(moms, said).sort()).toEqual(['Mommy in France', 'My mom ❤️', 'Nigerian Mum'])
    }
  )

  it('narrows with every word said', () => {
    expect(find(moms, 'my mom in France')).toEqual(['Mommy in France'])
    expect(find(moms, 'nigerian mom')).toEqual(['Nigerian Mum'])
    expect(find(moms, 'mom in Ghana')).toEqual([])
  })

  it('puts the closest name first', () => {
    expect(find(called('Dion', 'Dio Okafor', 'Dio'), 'dio')[0]).toBe('Dio')
  })

  it('forgives accents, a possessive and one slip', () => {
    expect(find(called('Zoé'), 'zoe')).toEqual(['Zoé'])
    expect(find(called('Tunde'), "tunde's")).toEqual(['Tunde'])
    expect(find(called('Tunde'), 'tudne')).toEqual(['Tunde'])
    expect(find(called('Tunde'), 'Bunmi')).toEqual([])
  })

  it('finds nobody for nothing', () => {
    expect(find(moms, ' ❤️ ')).toEqual([])
  })
})
