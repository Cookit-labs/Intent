import { randomUUID } from 'node:crypto'

import { stellarNetwork, type StellarNetworkName } from '@intent/config'

import { getSponsorTurns, type SponsorTurns } from '../server/sponsor-turns'

export interface SponsorTurn {
  /** The number the sponsor's next transaction must carry. */
  sequence: bigint
  release: () => Promise<void>
}

export interface SponsorTurnOptions {
  turns?: SponsorTurns
  fetchImpl?: typeof fetch
  horizonUrl?: string
  waitMs?: number
  pollMs?: number
}

/**
 * Waits for the sponsor to be free, then reads the number its next
 * transaction needs. Undefined when it stays busy.
 *
 * A transaction settles in about five seconds, so this lets through roughly
 * one every five seconds per sponsor. More than that needs several source
 * accounts.
 */
export async function takeSponsorTurn(
  sponsor: string,
  network: StellarNetworkName,
  options: SponsorTurnOptions = {}
): Promise<SponsorTurn | undefined> {
  const turns = options.turns ?? (await getSponsorTurns())
  const holder = randomUUID()
  const deadline = Date.now() + (options.waitMs ?? 20_000)
  while (!(await turns.take(sponsor, network, holder))) {
    if (Date.now() >= deadline) return undefined
    await new Promise((resolve) => setTimeout(resolve, options.pollMs ?? 500))
  }

  // A turn that can't be given back runs out by itself.
  const release = () => turns.release(sponsor, network, holder).catch(() => undefined)
  try {
    const horizonUrl = options.horizonUrl ?? stellarNetwork.horizonUrl
    const res = await (options.fetchImpl ?? fetch)(`${horizonUrl}/accounts/${sponsor}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`Horizon ${res.status}`)
    const { sequence } = (await res.json()) as { sequence: string }
    return { sequence: BigInt(sequence) + BigInt(1), release }
  } catch (e) {
    await release()
    throw e
  }
}
