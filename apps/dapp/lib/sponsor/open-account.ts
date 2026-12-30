import { activeNetwork, stellarNetwork } from '@intent/config'
import { Keypair, Transaction } from '@stellar/stellar-sdk'

import { submitSignedSwap, type SubmitResult } from '../swap/submit'
import { smartAccountLimits, type BudgetRefusal } from './budget'
import { withSequence } from './smart-account'
import { commitToBudget, returnToBudget, sponsorKey } from './sponsor'
import { takeSponsorTurn } from './sponsor-turn'

/**
 * Opens a smart account, with the sponsor as payer. Only for a transaction this
 * server has just built: unlike a payment it carries no approval to check.
 */
export async function openSmartAccount(
  deployXdr: string,
  account: string
): Promise<SubmitResult | { ok: false; reason: BudgetRefusal | 'no_sponsor' | 'busy' }> {
  const key = sponsorKey()
  if (key === undefined) return { ok: false, reason: 'no_sponsor' }
  const sponsor = Keypair.fromSecret(key)
  const passphrase = stellarNetwork.networkPassphrase
  const tx = new Transaction(deployXdr, passphrase)

  const now = new Date()
  const fee = BigInt(tx.fee)
  const refusal = await commitToBudget(account, fee, smartAccountLimits(), now, undefined)
  if (refusal !== undefined) return { ok: false, reason: refusal }

  const turn = await takeSponsorTurn(sponsor.publicKey(), activeNetwork()).catch(() => undefined)
  if (turn === undefined) {
    await returnToBudget(account, fee, now, undefined)
    return { ok: false, reason: 'busy' }
  }
  const numbered = withSequence(tx, turn.sequence, passphrase)
  numbered.sign(sponsor)
  const result = await submitSignedSwap(numbered.toXDR())
  // Without a verdict it may still land and use up its number, so the turn is left to run out.
  if (result.ok || (result.reason !== 'unconfirmed' && result.reason !== 'network_error')) {
    await turn.release()
  }
  return result
}
