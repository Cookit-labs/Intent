import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { BANKS } from '../banks'

const MOBILE = join(__dirname, '../../..')

describe('banks', () => {
  it('has a logo for every one', () => {
    const missing = BANKS.filter(
      ({ code }) => !existsSync(join(MOBILE, `assets/banks/${code}.webp`))
    )
    expect(missing).toEqual([])
  })

  it('knows every bank the backend pays', () => {
    const served = readFileSync(join(MOBILE, '../dapp/lib/naira/banks.ts'), 'utf8')
    const theirs = [...served.matchAll(/code: '(\w+)',\s*name: '([^']+)'/g)]
    expect(theirs.length).toBeGreaterThan(0)
    expect(BANKS).toEqual(theirs.map(([, code, name]) => ({ code, name })))
  })
})
