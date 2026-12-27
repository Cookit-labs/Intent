import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { createApi } from './api'
import { toProblem } from './errors'
import { createFlow, type Flow } from './flow'
import { passkeyDevice } from './passkey'
import { sessionStore } from './store'
import type { Session } from './types'

const BASE_URL =
  (process.env.EXPO_PUBLIC_API_URL as string | undefined) ?? 'https://app.runintent.xyz/api'

const flow = createFlow({
  api: createApi({ baseUrl: BASE_URL, store: sessionStore }),
  passkey: passkeyDevice,
  store: sessionStore,
})

interface Account extends Flow {
  /** `undefined` when signed out. */
  session: Session | undefined
}

const AccountContext = createContext<Account | undefined>(undefined)

/** Renders nothing until the saved session has been read, so no screen flashes before the right one. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    void sessionStore.load().then((saved) => {
      setSession(saved)
      setReady(true)
    })
  }, [])

  // Kept apart from the session so the actions never change, and an effect can depend on one.
  const actions = useMemo<Flow>(() => {
    const keep = async (next: Promise<Session>) => {
      try {
        const value = await next
        setSession(value)
        return value
      } catch (e) {
        const problem = toProblem(e)
        if (problem.kind === 'signed-out') setSession(undefined)
        throw problem
      }
    }
    return {
      createAccount: () => keep(flow.createAccount()),
      signIn: () => keep(flow.signIn()),
      refreshAccount: () => keep(flow.refreshAccount()),
      addRecovery: () => keep(flow.addRecovery()),
      remindLater: () => keep(flow.remindLater()),
      signOut: async () => {
        setSession(undefined)
        await flow.signOut()
      },
    }
  }, [])
  const account = useMemo<Account>(() => ({ session, ...actions }), [session, actions])

  return ready ? (
    <AccountContext.Provider value={account}>{children}</AccountContext.Provider>
  ) : null
}

export function useAccount(): Account {
  const account = useContext(AccountContext)
  if (account === undefined) throw new Error('useAccount needs an AccountProvider above it')
  return account
}
