import { Redirect, router } from 'expo-router'
import { useEffect, useState } from 'react'

import fingerprint from '../../assets/onboarding/fingerprint.webp'
import { useAccount } from '../account/AccountProvider'
import { waitLeft } from '../account/recovery'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'
import { Scene } from '../ui/Scene'
import { useTask } from '../useTask'

const TICK_MS = 30_000

/** A new phone taking over: the wait on that phone, and the way to stop it on any other. */
export default function Recovering() {
  const { session, cancelRecovery, finishRecovery } = useAccount()
  const { busy, problem, run } = useTask()
  const [now, setNow] = useState(Date.now)
  const recovery = session?.recovery
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/home'))

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [])

  if (!recovery) return <Redirect href="/home" />
  const left = waitLeft(recovery.readyAt, now)

  if (!recovery.here) {
    return (
      <Scene
        picture={fingerprint}
        light="is this"
        bold="you?"
        body={`Someone asked to move your account to a new phone. It moves ${left === undefined ? 'any moment now' : `in ${left}`} unless you stop it.`}
      >
        <Notice problem={problem} />
        <Button
          kind="light"
          label={problem === undefined ? 'Not me, stop it' : 'Try again'}
          busy={busy}
          onPress={() => run(cancelRecovery)}
        />
        <Button kind="ghost" label="Yes, it's my new phone" disabled={busy} onPress={leave} />
      </Scene>
    )
  }
  return (
    <Scene
      picture={fingerprint}
      light={left === undefined ? 'your wait' : 'you can pay in'}
      bold={left === undefined ? 'is over.' : `${left}.`}
      body={
        left === undefined
          ? 'Use your passkey once more and this phone takes over from your old one.'
          : 'The wait gives you time to stop anyone who tries this without you. Your money stays where it is.'
      }
    >
      <Notice problem={problem} />
      {left === undefined ? (
        <Button
          kind="light"
          label={problem === undefined ? 'Finish' : 'Try again'}
          busy={busy}
          onPress={() => run(finishRecovery)}
        />
      ) : null}
      <Button
        kind={left === undefined ? 'ghost' : 'light'}
        label="Back to Home"
        disabled={busy}
        onPress={leave}
      />
    </Scene>
  )
}
