import { describe, expect, it } from 'vitest'

import type { Person } from '../../people/people'
import { askWhich, optionsFor, priced, readPay, readReply, type Pay } from '../pay'

const gtb = { code: '058', bank: 'Guaranty Trust Bank', number: '0123456789', holder: 'ADA' }
const opay = { code: '100004', bank: 'OPay', number: '8012345678', holder: 'ADA' }
const DIO: Person = { id: 'd', name: 'Dio', wallets: ['dio.xlm'], banks: [] }
const MOM: Person = { id: 'm', name: 'Nigerian mom', wallets: [], banks: [gtb, opay] }
const FRANCE: Person = { id: 'f', name: 'Mommy in France', wallets: ['mommy.xlm'], banks: [] }

describe('reading a payment to somebody by name', () => {
  it.each<[string, Pay]>([
    ['send Dio 25 USDC', { who: 'Dio', amount: '25', unit: 'USDC', into: 'wallet' }],
    ['Send 25 USDC to Dio', { who: 'Dio', amount: '25', unit: 'USDC', into: 'wallet' }],
    [
      'please send $25 to my mom ❤️',
      { who: 'my mom ❤️', amount: '25', unit: 'USDC', into: 'wallet' },
    ],
    [
      'send $25 equivalent in naira to my mom',
      { who: 'my mom', amount: '25', unit: 'USDC', into: 'bank' },
    ],
    ['send my mom $25 in naira', { who: 'my mom', amount: '25', unit: 'USDC', into: 'bank' }],
    ['send $25 to my mom in naira', { who: 'my mom', amount: '25', unit: 'USDC', into: 'bank' }],
    [
      'Send ₦20,000 to Mommy in France',
      { who: 'Mommy in France', amount: '20000', unit: 'NGN', into: 'bank' },
    ],
    ['send mom 20k naira', { who: 'mom', amount: '20000', unit: 'NGN', into: 'bank' }],
    [
      "pay 10 dollars to Dio's bank account",
      { who: 'Dio', amount: '10', unit: 'USDC', into: 'bank' },
    ],
    ['send Dio $5 to his bank', { who: 'Dio', amount: '5', unit: 'USDC', into: 'bank' }],
    ['off-ramp 20 USDC to mum', { who: 'mum', amount: '20', unit: 'USDC', into: 'bank' }],
    ['send 12.5 AQUA to Dio', { who: 'Dio', amount: '12.5', unit: 'AQUA', into: 'wallet' }],
    ['send money to Dio', { who: 'Dio', unit: 'USDC', into: 'wallet' }],
  ])('reads "%s"', (text, pay) => {
    expect(readPay(text)).toEqual(pay)
  })

  it.each([
    'Off-ramp 20 USDC to my bank',
    'Send ₦20,000 to my bank',
    'send me 25 USDC',
    'send 25 USDC',
    'send 25 USDC to Dio and 10 to mom',
    'swap 5 XLM to USDC and send it to Dio',
    'send 1,00 USDC to Dio',
    'How do I send money to Dio?',
    'What is my balance?',
  ])('leaves "%s" alone', (text) => {
    expect(readPay(text)).toBeUndefined()
  })
})

describe('asking which one', () => {
  const pay: Pay = { who: 'mom', amount: '25', unit: 'USDC', into: 'wallet' }

  it('asks even when there is only one place', () => {
    expect(askWhich({ ...pay, who: 'Dio' }, [DIO])).toBe(
      'This wallet address is saved under Dio. Do you want to use it, or another one?'
    )
  })

  it('offers bank accounts when there is no address, and the other way around', () => {
    expect(askWhich(pay, [MOM])).toBe(
      'Nigerian mom has no wallet address saved, but there are 2 bank accounts. Which one do you want to use?'
    )
    expect(optionsFor(pay, [MOM]).map(({ place }) => place.kind)).toEqual(['bank', 'bank'])
    expect(askWhich({ ...pay, into: 'bank' }, [DIO])).toContain(
      'no bank account saved, but there is a wallet address'
    )
  })

  it('lists everybody who matches', () => {
    expect(askWhich(pay, [MOM, FRANCE])).toContain('2 people you saved match "mom"')
    expect(optionsFor(pay, [MOM, FRANCE])).toHaveLength(3)
  })

  it('says so when nobody matches', () => {
    expect(askWhich(pay, [])).toContain(`I don't have anyone saved as "mom"`)
  })
})

describe('what it comes to', () => {
  const naira: Pay = { who: 'mom', amount: '20000', unit: 'NGN', into: 'bank' }
  const options = optionsFor(naira, [MOM])

  it('turns naira into dollars, rounded up', () => {
    expect(priced(naira, options, 1496)).toEqual({
      asset: 'USDC',
      amount: '13.37',
      note: '₦20,000.00 is about 13.37 USDC today.',
    })
  })

  it('never puts naira in a dollar box when the rate is missing', () => {
    expect(priced(naira, options, undefined)).toMatchObject({ asset: 'USDC', amount: undefined })
  })

  it('says what dollars come to at a bank, and leaves other coins alone', () => {
    const usdc: Pay = { ...naira, amount: '25', unit: 'USDC' }
    expect(priced(usdc, options, 1496).note).toBe('25 USDC is about ₦37,400.00 today.')
    expect(priced({ ...usdc, unit: 'XLM' }, options, 1496).note).toContain('paid from USDC')
    expect(priced(usdc, optionsFor(usdc, [DIO]), 1496).note).toBeUndefined()
  })
})

describe('reading the answer', () => {
  const pay: Pay = { who: 'mom', amount: '25', unit: 'USDC', into: 'wallet' }

  it('takes a yes only when there is one choice', () => {
    expect(readReply({ pay, people: [DIO] }, 'yes')).toMatchObject({ kind: 'open' })
    expect(readReply({ pay, people: [MOM] }, 'yes')).toBeUndefined()
  })

  it('narrows by name, and stops at a no', () => {
    for (const text of ['the one in France', 'Mommy in France']) {
      expect(readReply({ pay, people: [MOM, FRANCE] }, text)).toEqual({
        kind: 'narrowed',
        pending: { pay, people: [FRANCE] },
      })
    }
    expect(readReply({ pay, people: [MOM, FRANCE] }, 'what is my balance')).toBeUndefined()
    expect(readReply({ pay, people: [DIO] }, 'no, another one')).toEqual({ kind: 'none' })
  })

  it('fills in a missing amount, but never guesses its currency for a bank', () => {
    const open: Pay = { who: 'mom', unit: 'USDC', into: 'bank' }
    expect(readReply({ pay: open, people: [MOM] }, '20,000 naira')).toMatchObject({
      pending: { pay: { amount: '20000', unit: 'NGN' } },
    })
    expect(readReply({ pay: open, people: [MOM] }, '20,000')).toBeUndefined()
    expect(readReply({ pay: { ...open, into: 'wallet' }, people: [DIO] }, '25')).toMatchObject({
      pending: { pay: { amount: '25', unit: 'USDC' } },
    })
  })
})
