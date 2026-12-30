import { NextResponse } from 'next/server'

import { enforceRateLimit } from '../../../../lib/server/rate-limit'
import { transcribe } from '../../../../lib/server/transcribe'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** A minute of speech from the app is about half of this. */
const MAX_BYTES = 1_000_000
const TYPES = ['audio/mp4', 'audio/m4a', 'audio/x-m4a']

/** A voice message from the app, as text. The body is the recording itself. */
export async function POST(request: Request): Promise<NextResponse> {
  const limited = await enforceRateLimit(request, 'voice')
  if (limited !== undefined) return limited

  const type = request.headers.get('content-type')?.split(';')[0]?.trim() ?? ''
  if (!TYPES.includes(type)) return NextResponse.json({ error: 'invalid_audio' }, { status: 415 })
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) {
    return NextResponse.json({ error: 'too_long' }, { status: 413 })
  }
  const audio = await request.arrayBuffer()
  if (audio.byteLength === 0) return NextResponse.json({ error: 'invalid_audio' }, { status: 400 })
  if (audio.byteLength > MAX_BYTES) return NextResponse.json({ error: 'too_long' }, { status: 413 })

  const result = await transcribe(audio, type)
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.error === 'not_configured' ? 503 : 502 }
    )
  }
  return NextResponse.json({ text: result.text })
}
