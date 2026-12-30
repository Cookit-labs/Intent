import { describe, expect, it, vi } from 'vitest'

import { transcribe } from '../server/transcribe'

const audio = new Uint8Array([1, 2, 3]).buffer
const answering = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })))

describe('transcribe', () => {
  it('joins what was said and leaves out words made up over silence', async () => {
    const send = answering({
      segments: [
        { text: ' Send 10 USDC', no_speech_prob: 0.01 },
        { text: ' to Bola.', no_speech_prob: 0.02 },
        { text: ' Thank you.', no_speech_prob: 0.93 },
      ],
    })
    expect(await transcribe(audio, 'audio/mp4', 'key', send)).toEqual({
      ok: true,
      text: 'Send 10 USDC to Bola.',
    })
  })

  it('hears nothing in noise, and never suggests words to the model', async () => {
    const send = answering({ segments: [{ text: ' .', no_speech_prob: 0.1 }] })
    expect(await transcribe(audio, 'audio/mp4', 'key', send)).toEqual({ ok: true, text: '' })
    expect((send.mock.calls[0]?.[1]?.body as FormData).has('prompt')).toBe(false)
  })

  it('sends nothing without a key', async () => {
    const send = answering({})
    expect(await transcribe(audio, 'audio/mp4', '', send)).toEqual({
      ok: false,
      error: 'not_configured',
    })
    expect(send).not.toHaveBeenCalled()
  })

  it('tries once more when the connection drops', async () => {
    const send = answering({ segments: [{ text: ' Hello.' }] })
    send.mockRejectedValueOnce(new Error('dropped'))
    expect(await transcribe(audio, 'audio/mp4', 'key', send)).toEqual({ ok: true, text: 'Hello.' })
    expect(send).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['a refusal', answering({}, 429)],
    ['an answer it cannot read', answering({ text: 'hi' })],
    ['no connection', vi.fn<typeof fetch>(() => Promise.reject(new Error('down')))],
  ])('reports %s as unavailable', async (_name, send) => {
    expect(await transcribe(audio, 'audio/mp4', 'key', send)).toEqual({
      ok: false,
      error: 'unavailable',
    })
  })
})
