/**
 * Who a payment can go to, by the shape of what was typed. The forms are the ones the backend's
 * `/send/resolve` reads, plus another Intent account, whose address starts with C.
 */
export type RecipientKind = 'account' | 'intent' | 'name'

const XLM_NAME = /^(?:[a-z]{1,15}\.)+xlm$/i
const FEDERATION = /^[^*\s]+\*[a-z0-9.-]+\.[a-z]{2,}$/i
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function recipientKind(typed: string): RecipientKind | undefined {
  const text = typed.trim()
  if (/^G[A-Z2-7]{55}$/.test(text)) return 'account'
  if (isIntentAddress(text)) return 'intent'
  if (XLM_NAME.test(text) || FEDERATION.test(text)) return 'name'
  return undefined
}

/**
 * A smart account's address, checksum included. Checked here because `/send/resolve` only knows
 * classic accounts, and one wrong letter would send the money to nobody.
 */
export function isIntentAddress(text: string): boolean {
  if (!/^C[A-Z2-7]{55}$/.test(text)) return false
  const bytes: number[] = []
  let buffer = 0
  let bits = 0
  for (const letter of text) {
    buffer = (buffer << 5) | BASE32.indexOf(letter)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
      buffer &= (1 << bits) - 1
    }
  }
  // CRC-16/XModem over everything before it, low byte first.
  let crc = 0
  for (const byte of bytes.slice(0, 33)) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i += 1) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff
  }
  return bytes[33] === (crc & 0xff) && bytes[34] === crc >> 8
}

/** `GABCDE…UVWXYZ`: enough of both ends to compare. */
export function shortAddress(address: string): string {
  return address.length <= 14 ? address : `${address.slice(0, 6)}…${address.slice(-6)}`
}
