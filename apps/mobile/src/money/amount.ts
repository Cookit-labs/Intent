/** Stellar amounts carry seven decimals. Counted in whole units of the last one, never in floats. */
const DECIMALS = 7
const UNIT = 10n ** BigInt(DECIMALS)

/**
 * What the person typed as a plain decimal, or `undefined` when it isn't an amount above zero.
 *
 * Some phones' number pads only have a comma, so one comma is read as the decimal point. "1,000" is
 * refused: it could mean a thousand or one.
 */
export function parseAmount(typed: string): string | undefined {
  const text = typed.trim()
  if (/^\d+,\d{3}$/.test(text)) return undefined
  const match = /^(\d{1,12})(?:[.,](\d{0,7}))?$/.exec(text)
  if (match === null) return undefined
  const whole = (match[1] ?? '0').replace(/^0+(?=\d)/, '')
  const amount = match[2] ? `${whole}.${match[2]}` : whole
  return toUnits(amount) > 0n ? amount : undefined
}

export function toUnits(amount: string): bigint {
  const [whole = '0', fraction = ''] = amount.split('.')
  return BigInt(whole) * UNIT + BigInt(fraction.slice(0, DECIMALS).padEnd(DECIMALS, '0'))
}

export function fromUnits(units: string | bigint): string {
  const value = BigInt(units)
  const fraction = (value % UNIT).toString().padStart(DECIMALS, '0').replace(/0+$/, '')
  return fraction === '' ? String(value / UNIT) : `${value / UNIT}.${fraction}`
}

/** The least a swap may give, after `bps` hundredths of a percent, rounded down. */
export function atLeast(units: string, bps: number): string {
  return ((BigInt(units) * BigInt(10_000 - bps)) / 10_000n).toString()
}

function grouped(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+$)/g, ',')
}

/** `1234.5` as `$1,234.50`, cut to the cent so it never shows more than there is. */
export function dollars(amount: string): string {
  const [whole = '0', cents = ''] = amount.split('.')
  return `$${grouped(whole)}.${cents.slice(0, 2).padEnd(2, '0')}`
}

export function naira(amount: number | string): string {
  const [whole = '0', kobo = ''] = (typeof amount === 'number' ? amount.toFixed(2) : amount).split(
    '.'
  )
  return `₦${grouped(whole)}.${kobo.slice(0, 2).padEnd(2, '0')}`
}

/** `1234.5000000`, `USDC` as `1,234.5 USDC`. Never rounded: this is what gets approved. */
export function coins(amount: string, asset: string): string {
  const [whole = '0', fraction] = fromUnits(toUnits(amount)).split('.')
  return `${grouped(whole)}${fraction === undefined ? '' : `.${fraction}`} ${asset}`
}
