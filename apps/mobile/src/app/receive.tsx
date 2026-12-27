import { useFocusEffect } from 'expo-router'
import { useCallback } from 'react'
import { Share } from 'react-native'

import { useAccount } from '../account/AccountProvider'
import { isFunded } from '../account/flow'
import { NETWORK_NAME } from '../backend'
import { dollars } from '../money/amount'
import { Button } from '../ui/Button'
import { Details } from '../ui/Details'
import { ICONS } from '../ui/Icon'
import { Notice } from '../ui/Notice'
import { Points } from '../ui/Points'
import { Screen } from '../ui/Screen'
import { Body, Headline } from '../ui/Text'
import { useTask } from '../useTask'

const POINTS = [
  {
    d: ICONS.key,
    text: 'If you lose every device with your key, nobody can get your money back, not even Intent. Add a second device once money arrives.',
  },
  {
    d: ICONS.lock,
    text: `Send only USDC, and only on ${NETWORK_NAME}. Anything else may be lost for good.`,
  },
  {
    d: ICONS.send,
    text: 'Some exchanges and wallets refuse addresses that start with C. Send a small amount first.',
  },
]

/** Where to send a first deposit, and what to know before doing it. */
export default function Receive() {
  const { session, refreshAccount } = useAccount()
  const { busy, problem, run } = useTask()
  const address = session?.address
  const balance = session?.balanceUsd

  const check = useCallback(() => run(refreshAccount), [run, refreshAccount])
  useFocusEffect(check)

  return (
    <Screen
      back
      footer={
        <>
          <Notice problem={problem} />
          {address === undefined ? null : (
            <Button
              label="Share your address"
              onPress={() => void Share.share({ message: address })}
            />
          )}
          <Button kind="secondary" label="Check my balance" busy={busy} onPress={check} />
        </>
      }
    >
      <Headline light="add money to" bold="your account." />
      <Body>
        {balance !== undefined && isFunded(balance)
          ? `Your balance is ${dollars(balance)}.`
          : 'Nothing has arrived yet. Your balance changes here once it does.'}
      </Body>
      <Details
        rows={[
          { label: 'Asset', value: 'USDC' },
          { label: 'Network', value: NETWORK_NAME },
          { label: 'Address', value: address ?? 'Not ready yet' },
        ]}
      />
      <Points items={POINTS} />
    </Screen>
  )
}
