import type { Session, SessionStore } from '../types'

export function memoryStore(initial?: Session): SessionStore & { current(): Session | undefined } {
  let session = initial
  return {
    load: () => Promise.resolve(session),
    save: (next) => {
      session = next
      return Promise.resolve()
    },
    clear: () => {
      session = undefined
      return Promise.resolve()
    },
    current: () => session,
  }
}
