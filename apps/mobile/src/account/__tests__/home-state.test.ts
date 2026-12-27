import { describe, expect, it } from 'vitest'

import { homeState } from '../home-state'
import type { Session } from '../types'

const SESSION: Session = { accessToken: 'a', refreshToken: 'r', credentialId: 'main' }

describe('home state', () => {
  it('claims nothing until a balance has been read', () => {
    expect(homeState(undefined)).toBe('unknown')
    expect(homeState(SESSION)).toBe('unknown')
  })

  it('is empty at zero, however it is written', () => {
    expect(homeState({ ...SESSION, balanceUsd: '0' })).toBe('empty')
    expect(homeState({ ...SESSION, balanceUsd: '0.00' })).toBe('empty')
  })

  it('asks for a recovery device once there is money, and stops when one is added', () => {
    const funded = { ...SESSION, balanceUsd: '25.00' }
    expect(homeState(funded)).toBe('unprotected')
    expect(homeState({ ...funded, recoveryAdded: false })).toBe('unprotected')
    expect(homeState({ ...funded, recoveryAdded: true })).toBe('active')
  })

  it('does not call an account protected because the reminder was put off', () => {
    expect(homeState({ ...SESSION, balanceUsd: '25.00', remindAt: 9e15 })).toBe('unprotected')
  })
})
