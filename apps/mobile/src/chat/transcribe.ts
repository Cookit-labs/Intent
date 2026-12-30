import { fetch } from 'expo/fetch'
import { File } from 'expo-file-system'

import { Problem } from '../account/errors'

import { tidy } from './heard'

const TIMEOUT_MS = 30_000

/** A recording on this phone, and how it looked while it was made. */
export interface VoiceNote {
  uri: string
  seconds: number
  levels: number[]
}

/** Turns a recording into text on the backend. */
export async function transcribe(baseUrl: string, { uri }: VoiceNote): Promise<string> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(`${baseUrl}/voice/transcribe`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'audio/mp4' },
      body: await new File(uri).bytes(),
      signal: abort.signal,
    }).catch((e: unknown) => {
      throw new Problem(abort.signal.aborted ? 'backend-down' : 'offline', { cause: e })
    })
    if (!response.ok) throw new Problem('backend-down')
    const { text } = (await response.json()) as { text?: unknown }
    if (typeof text !== 'string') throw new Problem('backend-down')
    const said = tidy(text)
    if (said === '') {
      throw new Problem('refused', { message: "I didn't hear any words in that." })
    }
    return said
  } finally {
    clearTimeout(timer)
  }
}

/** Takes a recording off this phone. */
export function discard(uri: string) {
  try {
    new File(uri).delete()
  } catch {
    // The phone clears its cache by itself.
  }
}
