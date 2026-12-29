import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { api, device, onSignedOut } from '../backend'
import { beginsAgain } from '../preview'
import { setFlag } from '../useFlag'

import { toProblem } from './errors'
import { createFlow, type Flow } from './flow'
import { sessionStore } from './store'
import type { Session } from './types'

const flow = createFlow({
  api,
  passkey: device,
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
    void Promise.all([sessionStore.load(), beginsAgain()]).then(([saved, again]) => {
      if (again) setFlag('introduced', false)
      else setSession(saved)
      setReady(true)
    })
  }, [])

  useEffect(() => onSignedOut(() => setSession(undefined)), [])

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
      sendRecoveryCode: (email) => flow.sendRecoveryCode(email),
      addRecoveryEmail: (proof) => keep(flow.addRecoveryEmail(proof)),
      // Not kept: that would leave the lost phone's screens for Home before the wait has started.
      findAccount: () => flow.findAccount(),
      startRecovery: (proof) => keep(flow.startRecovery(proof)),
      cancelRecovery: () => keep(flow.cancelRecovery()),
      finishRecovery: () => keep(flow.finishRecovery()),
      remindLater: () => keep(flow.remindLater()),
      deleteAccount: async (leavingUsd) => {
        await flow.deleteAccount(leavingUsd)
        setSession(undefined)
      },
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
