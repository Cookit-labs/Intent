import { useAccount } from './account/AccountProvider'
import { CHAINS, type ChainId } from './money/chains'

/** Where the person has an account, and its address there. */
export function useOpenChains(): {
  open: ChainId[]
  addressOn: (chain: ChainId) => string | undefined
} {
  const { session } = useAccount()
  const addresses: Record<string, string | undefined> = {
    ...session?.addresses,
    ...(session?.address === undefined ? {} : { stellar: session.address }),
  }
  const addressOn = (chain: ChainId) => addresses[chain]
  // Before the address is known, Stellar is still where every account starts.
  const open = CHAINS.map(({ id }) => id).filter(
    (id) => id === 'stellar' || addressOn(id) !== undefined
  )
  return { open, addressOn }
}
