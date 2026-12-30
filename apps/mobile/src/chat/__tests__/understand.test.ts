import { describe, expect, it, vi } from 'vitest'

import { readLocally, understand } from '../understand'

const swap = {
  outcome: 'act',
  action: 'swap',
  tokenIn: 'XLM',
  tokenOut: 'USDC',
  amountUsd: 50,
  amountStated: true,
  amountIsUsd: false,
  amountOf: 'sent',
  followOn: null,
  style: 'market',
  instruction: 'Swap 50 XLM to USDC',
}

function ask(answer: Record<string, unknown>, text = 'something') {
  const read = vi.fn(() => Promise.resolve(answer))
  return { read, answer: understand({ read }, [{ role: 'user', content: text }], [], 'C') }
}

describe('understanding a message', () => {
  it.each([
    ['Send 25 USDC to deon.xlm', { kind: 'send', asset: 'USDC', amount: '25', to: 'deon.xlm' }],
    [
      'pay 1,250.5 xlm to deon.xlm.',
      { kind: 'send', asset: 'XLM', amount: '1250.5', to: 'deon.xlm' },
    ],
    ['Off-ramp 20 USDC to my bank', { kind: 'offramp', amount: '20' }],
    ['cash out $20', { kind: 'offramp', amount: '20' }],
    ['Send ₦20,000 to my bank', { kind: 'offramp' }],
  ])('reads "%s" without a model', async (text, expected) => {
    const { read, answer } = ask({}, text)
    await expect(answer).resolves.toEqual(expected)
    expect(read).not.toHaveBeenCalled()
  })

  it.each(['How does an off-ramp work?', 'Swap 5 XLM to USDC and send it to my bank'])(
    'leaves "%s" to the backend',
    (text) => {
      expect(readLocally(text)).toBeUndefined()
    }
  )

  it('reads a payment to somebody by name without a model, saved or not', () => {
    const dio = { id: 'd', name: 'Dio', wallets: ['dio.xlm'], banks: [] }
    expect(readLocally('send dio 25 USDC', [dio])).toMatchObject({ kind: 'pay', people: [dio] })
    expect(readLocally('Send 25 USDC to my friend', [dio])).toMatchObject({
      kind: 'pay',
      people: [],
    })
    expect(readLocally('send money to the exchange', [dio])).toBeUndefined()
    expect(readLocally('send $25 to deon.xlm', [dio])).toEqual({
      kind: 'send',
      asset: 'USDC',
      amount: '25',
      to: 'deon.xlm',
    })
  })

  it('races a swap with the reading it was given', async () => {
    await expect(ask(swap).answer).resolves.toEqual({
      kind: 'race',
      body: {
        chain: 'stellar',
        text: 'Swap 50 XLM to USDC',
        account: 'C',
        reading: {
          tokenIn: 'XLM',
          tokenOut: 'USDC',
          amount: 50,
          amountIsUsd: false,
          amountOf: 'sent',
          style: 'market',
        },
      },
    })
  })

  it.each([
    [{ ...swap, action: 'supply' }, "can't do that from the phone"],
    [{ ...swap, style: 'limit' }, "can't do that from the phone"],
    [{ ...swap, followOn: { kind: 'offramp' } }, 'one thing at a time'],
    [{ ...swap, amountStated: false, amountUsd: 0 }, 'How much'],
    [{ outcome: 'unavailable', reason: 'unreadable' }, "can't read that"],
    [{ outcome: 'help', reply: 'I can cash out for you.' }, 'I can off-ramp for you.'],
  ])('says so instead of racing %#', async (answer, words) => {
    await expect(ask(answer).answer).resolves.toMatchObject({
      kind: 'say',
      text: expect.stringContaining(words) as string,
    })
  })

  it.each([
    ['I want to off-ramp 50 USDC', { tokenIn: 'USDC', amountUsd: 50 }, { amount: '50' }],
    ['I want to off-ramp 50 XLM', { tokenIn: 'XLM', amountUsd: 50 }, {}],
    ['I want to off-ramp $50 of XLM', { tokenIn: 'XLM', amountUsd: 50, amountIsUsd: true }, {}],
    ['I want 20,000 naira off-ramped', { tokenIn: 'USDC', amountUsd: 20000 }, {}],
  ])('only fills in an amount of USDC for "%s"', async (text, reading, filled) => {
    const answer = { outcome: 'act', action: 'offramp', amountStated: true, ...reading }
    await expect(ask(answer, text).answer).resolves.toEqual({ kind: 'offramp', ...filled })
  })

  it('keeps a question open for the answer', async () => {
    await expect(ask({ outcome: 'ask', question: 'Which token?' }).answer).resolves.toEqual({
      kind: 'say',
      text: 'Which token?',
      asked: true,
    })
  })
})
