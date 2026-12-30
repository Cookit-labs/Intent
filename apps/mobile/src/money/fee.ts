import { coins, fromUnits, toUnits } from './amount'

/** What Intent charges to send, in hundredths of a percent. The backend must charge the same. */
export const FEE_BPS: number = 0

/** The rate, for beside the fee. Nothing while sending is free. */
export const FEE_RATE = FEE_BPS === 0 ? undefined : `${FEE_BPS / 100}%`

/** The fee on a payment, in the same coin, on top of what the other person gets. Rounded down. */
export function feeOn(amount: string, bps = FEE_BPS): { fee: string; total: string } {
  const sent = toUnits(amount)
  const fee = (sent * BigInt(bps)) / 10_000n
  return { fee: fromUnits(fee), total: fromUnits(sent + fee) }
}

export const feeLabel = (fee: string, asset: string) =>
  toUnits(fee) === 0n ? 'Free' : coins(fee, asset)
