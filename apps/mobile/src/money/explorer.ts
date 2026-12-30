/** Stellar Expert, which the web app links to as well. */
const EXPLORER = 'https://stellar.expert/explorer'

/** A payment's page, or nothing for something that isn't a payment's ID. */
export function txUrl(hash: string, realMoney: boolean): string | undefined {
  if (!/^[0-9a-f]{64}$/i.test(hash)) return undefined
  return `${EXPLORER}/${realMoney ? 'public' : 'testnet'}/tx/${hash}`
}

export function accountUrl(address: string, realMoney: boolean): string | undefined {
  if (!/^[GC][A-Z2-7]{55}$/.test(address)) return undefined
  return `${EXPLORER}/${realMoney ? 'public' : 'testnet'}/${address.startsWith('C') ? 'contract' : 'account'}/${address}`
}
