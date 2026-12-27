/*
 * The made-up account behind the balance demo. Nothing here reads a real account or calls the
 * backend, and nothing in it can move money.
 */

export const SAMPLE_LABEL = 'Sample data — not a real account'

export const SAMPLE_ASSETS = [
  { code: 'USDC', name: 'Digital dollars', network: 'Stellar', amount: '940.00', usd: '940.00' },
  { code: 'XLM', name: 'Stellar lumens', network: 'Stellar', amount: '1,150', usd: '310.50' },
] as const

export const SAMPLE_TOTAL = '1250.50'

export const FIRST_QUESTION = 'What is my current balance?'

export const FOLLOW_UPS = [
  {
    question: 'Show my USDC balance',
    answer: 'This sample account holds 940.00 USDC on Stellar, worth $940.00.',
  },
  {
    question: 'Which networks hold my assets?',
    answer: 'Both are on Stellar, the network the Intent mobile beta uses.',
  },
] as const
