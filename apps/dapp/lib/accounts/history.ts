import type { ChainAccountAdapter } from '@intent/accounts'

import { reportError } from '../server/report'
import { sacFor } from '../swap/build-soroban'
import { heldAssets } from './holdings'
import type { AccountStore, SmartAccount, StoredTransfer } from './store'

/** Everything that reached or left an account, newest first. Reads what is new from the network. */
export async function history(
  { store, accounts }: { store: AccountStore; accounts: ChainAccountAdapter },
  account: SmartAccount
): Promise<StoredTransfer[]> {
  const codes = new Map(heldAssets().map((asset) => [sacFor(asset), asset.code]))
  let failure: unknown
  try {
    const { transfers, next } = await accounts.transfers(
      account.address,
      [...codes.keys()],
      await store.syncedTo(account)
    )
    await store.addTransfers(
      account,
      transfers.map(({ asset, ...moved }) => ({ ...moved, code: codes.get(asset) ?? asset })),
      next
    )
  } catch (e) {
    reportError('accounts/activity', e)
    failure = e
  }
  const known = await store.transfers(account)
  // An empty list would say that nothing ever arrived.
  if (failure !== undefined && known.length === 0) throw failure
  return known
}
