import { stellarNetwork } from '@intent/config'
import { TransactionBuilder } from '@stellar/stellar-sdk'
import { NextResponse } from 'next/server'

import { problem, signedInRoute } from '../../../../lib/accounts/http'
import { isAssertion } from '../../../../lib/accounts/passkeys'
import { submitPayment } from '../../../../lib/accounts/payments'
import { logExecution } from '../../../../lib/server/analytics'
import { readContractCall } from '../../../../lib/swap/plan-validator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Both are one contract call, and only a payment calls the asset itself. */
const isTransfer = (signedXdr: string) => {
  const tx = TransactionBuilder.fromXDR(signedXdr, stellarNetwork.networkPassphrase)
  return tx.operations.some((op) => readContractCall(op).functionName === 'transfer')
}

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/** Sends a payment its owner has approved. Sending the same one again never pays twice. */
export const POST = signedInRoute('submit', async ({ body, account, ...services }) => {
  const { envelope, credential } = body
  if (typeof envelope !== 'string' || !ID.test(envelope) || !isAssertion(credential)) {
    return problem(400, 'invalid_body', 'The payment could not be read.')
  }
  const payment = await services.store.payment(envelope, account.userId)
  if (payment === undefined || payment.account !== account.address) {
    return problem(404, 'unknown_payment', "We couldn't find that payment. Nothing was sent.")
  }
  const outcome = await submitPayment(services, account, payment, credential, (result, signedXdr) =>
    logExecution({
      kind: isTransfer(signedXdr) ? 'send' : 'swap',
      account: account.address,
      feeSponsored: true,
      result,
      signedXdr,
    })
  )
  return NextResponse.json(outcome)
})
