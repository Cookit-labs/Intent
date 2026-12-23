import * as SecureStore from 'expo-secure-store'

import type { Session, SessionStore } from './types'

const KEY = 'intent.session'
const OPTIONS: SecureStore.SecureStoreOptions = {
  // Never leaves this phone in a backup, and can't be read before the first unlock.
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
}

export const sessionStore: SessionStore = {
  async load() {
    try {
      const saved = await SecureStore.getItemAsync(KEY, OPTIONS)
      return saved === null ? undefined : (JSON.parse(saved) as Session)
    } catch {
      // Unreadable, for example after a restore to a new phone: sign in again with the passkey.
      return undefined
    }
  },
  save: (session) => SecureStore.setItemAsync(KEY, JSON.stringify(session), OPTIONS),
  clear: () => SecureStore.deleteItemAsync(KEY, OPTIONS),
}
