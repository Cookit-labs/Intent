import { router } from 'expo-router'
import { useEffect } from 'react'
import { Alert, Pressable } from 'react-native'

import fingerprint from '../../assets/onboarding/fingerprint.webp'
import { useAccount } from '../account/AccountProvider'
import { isFunded } from '../account/flow'
import { nameKey } from '../account/wallet-name'
import { dollars } from '../money/amount'
import { forgetPeople } from '../people/usePeople'
import { PREVIEW, setSample } from '../preview'
import { Button } from '../ui/Button'
import { Notice } from '../ui/Notice'
import { Scene } from '../ui/Scene'
import { Text } from '../ui/Text'
import { forget } from '../useSaved'
import { useTask } from '../useTask'

const isSure = (title: string, message: string) =>
  new Promise<boolean>((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    )
  })

/** Closes the account for good. Both app stores require this inside the app. */
export default function DeleteAccount() {
  const { session, refreshAccount, deleteAccount } = useAccount()
  const { busy, problem, run } = useTask()
  const balance = session?.balanceUsd
  const funded = isFunded(balance)
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/home'))

  useEffect(() => {
    void refreshAccount().catch(() => undefined)
  }, [refreshAccount])

  async function remove() {
    // Money may have arrived since the screen opened.
    const { address, balanceUsd } = await refreshAccount()
    const sure = await isSure(
      'Delete your account?',
      balanceUsd !== undefined && isFunded(balanceUsd)
        ? `You will lose the ${dollars(balanceUsd)} in it. Intent can't get it back for you.`
        : "This can't be undone."
    )
    if (!sure) return
    await deleteAccount()
    forget(nameKey(address))
    if (address !== undefined) await forgetPeople(address)
    if (PREVIEW) setSample('funded')
    Alert.alert(
      'Your account is deleted',
      "Your phone still has the Intent passkey. You can remove it in your phone's password settings."
    )
  }

  return (
    <Scene
      picture={fingerprint}
      light={funded ? 'you still have' : 'delete your'}
      bold={funded && balance !== undefined ? `${dollars(balance)}.` : 'account.'}
      body={
        funded
          ? "Move it out first. Once your account is deleted, Intent can't get it back for you."
          : 'This closes your account and erases what Intent has saved about you. Past payments stay on the blockchain.'
      }
      corner={
        <Pressable
          accessibilityRole="button"
          hitSlop={12}
          disabled={busy}
          onPress={leave}
          style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}
        >
          <Text weight={500} color="#ffffff" style={{ fontSize: 15 }}>
            Back
          </Text>
        </Pressable>
      }
    >
      <Notice problem={problem} />
      <Button
        kind="light"
        label={funded ? 'Move my money' : 'Keep my account'}
        disabled={busy}
        onPress={funded ? () => router.push('/pay') : leave}
      />
      <Button
        kind="ghost"
        label={problem !== undefined ? 'Try again' : funded ? 'Delete anyway' : 'Delete my account'}
        busy={busy}
        onPress={() => run(remove)}
      />
    </Scene>
  )
}
