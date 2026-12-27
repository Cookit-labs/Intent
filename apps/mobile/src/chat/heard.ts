export const MAX_MESSAGE = 500

/** Speech comes back with token names spelled out, which neither the reader nor the person expects. */
export function tidy(said: string): string {
  return said
    .replace(/\bu\.?\s?s\.?\s?d\.?\s?c\b\.?/gi, 'USDC')
    .replace(/\bx\.?\s?l\.?\s?m\b\.?/gi, 'XLM')
    .replace(/\boff ramp/gi, (words) => words.replace(' ', '-'))
    .trim()
}

/** What was already typed, then what was said. */
export function join(typed: string, said: string): string {
  return [typed.trim(), tidy(said)]
    .filter((part) => part !== '')
    .join(' ')
    .slice(0, MAX_MESSAGE)
}

/** What to tell the person when listening fails. Nothing when they stopped it themselves. */
export function voiceProblem(code: string): string | undefined {
  switch (code) {
    case 'aborted':
      return undefined
    case 'no-speech':
    case 'speech-timeout':
      return "I didn't hear anything. Tap the mic to try again."
    case 'not-allowed':
      return "Allow the microphone and speech recognition in your phone's settings to talk to Intent."
    case 'network':
      return 'Voice needs a connection. Try again, or type instead.'
    default:
      return "Voice isn't working right now. You can type instead."
  }
}
