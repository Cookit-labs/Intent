import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, Pressable } from 'react-native'

import fingerprint from '../../assets/onboarding/fingerprint.webp'
import { useAccount } from '../account/AccountProvider'
import { Problem } from '../account/errors'
import { isAmountLeft, isFunded, LEAVE_EASILY_USD } from '../account/flow'
import { nameKey } from '../account/wallet-name'
import { dollars } from '../money/amount'
import { forgetPeople } from '../people/usePeople'
import { PREVIEW, setSample } from '../preview'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Notice } from '../ui/Notice'
import { Scene } from '../ui/Scene'
import { Stage } from '../ui/Stage'
import { StageTitle } from '../ui/StageTitle'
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
  const { busy, problem, run, clear } = useTask()
  const balance = session?.balanceUsd
  const funded = isFunded(balance)
  const much = balance !== undefined && Number(balance) > LEAVE_EASILY_USD
  const [leaving, setLeaving] = useState(false)
  const [typed, setTyped] = useState('')
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/home'))

  useEffect(() => {
    void refreshAccount().catch(() => undefined)
  }, [refreshAccount])

  async function remove() {
    // Money may have arrived since the screen opened.
    const { address, balanceUsd = '0' } = await refreshAccount()
    // Typing the amount was the confirmation, so it isn't asked for again.
    if (leaving) {
      if (!isAmountLeft(typed, balanceUsd)) {
        setTyped('')
        throw new Problem('refused', {
          message: `Your balance is now ${dollars(balanceUsd)}. Nothing was deleted.`,
        })
      }
    } else if (Number(balanceUsd) > LEAVE_EASILY_USD) {
      setLeaving(true)
      return
    } else {
      const sure = await isSure(
        'Delete your account?',
        isFunded(balanceUsd)
          ? `You will lose the ${dollars(balanceUsd)} in it. Intent can't get it back for you.`
          : "This can't be undone."
      )
      if (!sure) return
    }
    await deleteAccount(balanceUsd)
    forget(nameKey(address))
    if (address !== undefined) await forgetPeople(address)
    if (PREVIEW) setSample('funded')
    Alert.alert(
      'Your account is deleted',
      "Your phone still has the Intent passkey. You can remove it in your phone's password settings."
    )
  }

  if (leaving && balance !== undefined) {
    const amount = dollars(balance)
    return (
      <Stage
        title="Delete account"
        onBack={busy ? undefined : () => setLeaving(false)}
        top={
          <StageTitle
            light="leave behind"
            bold={`${amount}?`}
            body="Once your account is deleted, Intent can't get this money back for you."
          />
        }
        footer={
          <>
            <Notice problem={problem} />
            <Button label="Move my money" disabled={busy} onPress={() => router.push('/pay')} />
            <Button
              kind="soft"
              label="Delete and leave it"
              busy={busy}
              disabled={!isAmountLeft(typed, balance)}
              onPress={() => run(remove)}
            />
          </>
        }
      >
        <Field
          label={`Type ${amount} to delete your account`}
          value={typed}
          onChangeText={(text) => {
            setTyped(text)
            clear()
          }}
          keyboardType="decimal-pad"
          editable={!busy}
        />
      </Stage>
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
        label={problem !== undefined ? 'Try again' : much ? 'Delete anyway' : 'Delete my account'}
        busy={busy}
        onPress={() => run(remove)}
      />
    </Scene>
  )
}
