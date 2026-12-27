import type { Quote } from '../money/api'

/*
 * One agent race, as `/agents/compete` streams it: the same frames the web chat reads
 * (`apps/dapp/lib/agents/events.ts`). The agents' talk between themselves isn't asked for, so only
 * the frames below arrive.
 */

export interface Agent {
  key: string
  name: string
  model: string
}

interface Proposal {
  agent: string
  reasoning: string
  projectedAvgPriceUsd: number
  /** Percent from the market price. Below zero is better. */
  projectedSlippagePct: number
  executionMode: 'fill' | 'rest' | 'split'
  thenAction?: string
}

export type Frame =
  | { type: 'competition:started'; competitionId: string; agents: Agent[] }
  | { type: 'competition:proposal'; proposal: Proposal; route?: unknown }
  | { type: 'competition:failed'; agent: string }
  | { type: 'competition:winner'; winner: string; unanimous: boolean }
  | { type: 'competition:error'; message: string }

export interface Entry {
  agent: Agent
  state: 'thinking' | 'answered' | 'failed'
  reasoning?: string
  price?: string
  /** Set when this plan is one swap the phone can approve. */
  quote?: Quote
}

export interface RaceState {
  id?: string
  entries: Entry[]
  winner?: string
  unanimous?: boolean
  done: boolean
  /** Why there is nothing to choose from. */
  error?: string
}

export const EMPTY_RACE: RaceState = { entries: [], done: false }

const NOBODY = 'No agent answered this time. Nothing was sent. Ask again in a moment.'

function isQuote(value: unknown): value is Quote {
  if (typeof value !== 'object' || value === null) return false
  const quote = value as Partial<Record<keyof Quote, unknown>>
  return (
    typeof quote.sendAmount === 'string' &&
    typeof quote.destAmount === 'string' &&
    /^\d+$/.test(quote.sendAmount) &&
    /^\d+$/.test(quote.destAmount) &&
    typeof (quote.from as { code?: unknown } | undefined)?.code === 'string' &&
    typeof (quote.to as { code?: unknown } | undefined)?.code === 'string'
  )
}

function priceLine({ projectedAvgPriceUsd: price, projectedSlippagePct: off }: Proposal): string {
  const each = `$${price.toFixed(4)} each`
  if (Math.abs(off) < 0.05) return `${each}, at the market price`
  return `${each}, ${Math.abs(off).toFixed(1)}% ${off < 0 ? 'better' : 'worse'} than the market`
}

export function raceReducer(state: RaceState, frame: Frame): RaceState {
  const change = (key: string, next: Partial<Entry>): Entry[] =>
    state.entries.map((entry) => (entry.agent.key === key ? { ...entry, ...next } : entry))

  switch (frame.type) {
    case 'competition:started':
      return {
        ...state,
        id: frame.competitionId,
        entries: frame.agents.map((agent) => ({ agent, state: 'thinking' })),
      }
    case 'competition:proposal': {
      const { proposal, route } = frame
      // A resting or split order is a different transaction, which the phone can't approve yet.
      const swap = proposal.executionMode === 'fill' && isQuote(route)
      return {
        ...state,
        entries: change(proposal.agent, {
          state: 'answered',
          reasoning: proposal.reasoning,
          price: priceLine(proposal),
          ...(swap ? { quote: route } : {}),
        }),
      }
    }
    case 'competition:failed':
      return { ...state, entries: change(frame.agent, { state: 'failed' }) }
    case 'competition:winner':
      return { ...state, winner: frame.winner, unanimous: frame.unanimous, done: true }
    case 'competition:error':
      return { ...state, done: true, error: frame.message }
    default:
      // A kind this version doesn't know.
      return state
  }
}

/** The stream is over: nobody is still thinking. */
export function endRace(state: RaceState): RaceState {
  const entries = state.entries.map((entry) =>
    entry.state === 'thinking' ? { ...entry, state: 'failed' as const } : entry
  )
  const answered = entries.some((entry) => entry.state === 'answered')
  return {
    ...state,
    entries,
    done: true,
    ...(answered || state.error !== undefined ? {} : { error: NOBODY }),
  }
}

/** Reads server-sent events, however the network cut them up. */
export async function readFrames(
  body: ReadableStream<Uint8Array>,
  onFrame: (frame: Frame) => void
): Promise<void> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += decoder.decode(value, { stream: true })
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() ?? ''
    for (const chunk of chunks) {
      try {
        onFrame(JSON.parse(chunk.replace(/^data: ?/, '')) as Frame)
      } catch {
        // One bad frame shouldn't end the race.
      }
    }
  }
}
