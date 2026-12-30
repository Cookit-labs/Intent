import { createHash } from 'node:crypto'

import { Address, StrKey, xdr } from '@stellar/stellar-sdk'

import { validateKey } from '../webauthn'

export const sha256 = (...parts: (Uint8Array | string)[]): Buffer => {
  const hash = createHash('sha256')
  for (const part of parts) hash.update(part)
  return hash.digest()
}

/**
 * The salt for a person's nth account. This must never change: every address depends on it,
 * including ones that hold money and are not open yet.
 */
export function accountSalt(index = 0): Buffer {
  const number = Buffer.alloc(4)
  number.writeUInt32BE(index)
  return sha256('intent.smart-account.v1', number)
}

/** What the factory's `predict_address` returns, without asking the network. */
export function predictStellarAddress(
  factory: string,
  publicKey: Uint8Array,
  networkPassphrase: string
): string {
  validateKey(publicKey)
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: sha256(networkPassphrase),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: new Address(factory).toScAddress(),
          salt: sha256(publicKey, accountSalt()),
        })
      ),
    })
  )
  return StrKey.encodeContract(sha256(preimage.toXdr()))
}
