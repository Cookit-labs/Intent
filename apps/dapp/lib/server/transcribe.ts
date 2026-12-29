const URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
/**
 * Not the turbo model: it says it is sure of the words it makes up over silence. No `prompt` is sent
 * either, because given example payments both models wrote one out of a silent recording.
 */
const MODEL = 'whisper-large-v3'
/** Usually about a second. Each try gets this long, and both fit in what the app waits. */
const TIMEOUT_MS = 8_000
const TRIES = 2
/** Above this the model thinks a stretch holds no speech, and what it wrote is made up. */
const SILENCE = 0.6

export type Transcript =
  | { ok: true; text: string }
  | { ok: false; error: 'not_configured' | 'unavailable' }

interface Segment {
  text: string
  no_speech_prob?: number
}

/** Turns a short recording into text. The recording is passed on and never stored here. */
export async function transcribe(
  audio: ArrayBuffer,
  type: string,
  key: string | undefined = process.env['GROQ_API_KEY'],
  send: typeof fetch = fetch
): Promise<Transcript> {
  if (key === undefined || key === '') return { ok: false, error: 'not_configured' }
  const form = new FormData()
  form.append('file', new Blob([audio], { type }), 'voice.m4a')
  form.append('model', MODEL)
  form.append('language', 'en')
  form.append('temperature', '0')
  form.append('response_format', 'verbose_json')
  try {
    const ask = () =>
      send(URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}` },
        body: form,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    let response: Response | undefined
    for (let left = TRIES; response === undefined; left -= 1) {
      try {
        response = await ask()
      } catch (e) {
        // Only a dropped connection is tried again, never a refusal.
        if (left <= 1) throw e
      }
    }
    if (!response.ok) return { ok: false, error: 'unavailable' }
    const { segments } = (await response.json()) as { segments?: Segment[] }
    if (!Array.isArray(segments)) return { ok: false, error: 'unavailable' }
    const text = segments
      .filter(({ no_speech_prob: silent = 0 }) => silent < SILENCE)
      .map((segment) => segment.text.trim())
      .join(' ')
      .trim()
    // Noise comes back as a lone full stop.
    return { ok: true, text: /[\p{L}\p{N}]/u.test(text) ? text : '' }
  } catch {
    return { ok: false, error: 'unavailable' }
  }
}
