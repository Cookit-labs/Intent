import { coins, naira } from './amount'
import type { MoneyApi, Order, OrderStatus, Race } from './api'

export interface ActivityItem {
  id: string
  kind: 'swap' | 'offramp'
  title: string
  detail: string
  amount: string
  /** ISO time, newest first. */
  at: string
  /** Set for an off-ramp. */
  bank?: string
  /** The payment on Stellar, when it is known. */
  hash?: string
  rows: { label: string; value: string }[]
}

const STATUS: Record<OrderStatus, string> = {
  waiting: 'Waiting for your payment',
  processing: 'On its way to the bank',
  paid: 'Paid',
  expired: 'Ran out of time',
  failed: 'The bank refused it',
}

function fromOrder(order: Order): ActivityItem {
  return {
    id: order.id,
    kind: 'offramp',
    title: order.bankName === '' ? 'Off-ramp' : `Off-ramp to ${order.bankName}`,
    detail: `${STATUS[order.status]} · ${coins(order.amount, order.coin.toUpperCase())}`,
    amount: naira(order.amountNgn),
    at: order.createdAt ?? '',
    bank: order.bankName,
    ...(order.paymentHash ? { hash: order.paymentHash } : {}),
    rows: [
      { label: 'Status', value: STATUS[order.status] },
      { label: 'You paid', value: coins(order.amount, order.coin.toUpperCase()) },
      { label: 'They get', value: naira(order.amountNgn) },
      { label: 'Account name', value: order.accountName },
      { label: 'Bank', value: `${order.bankName} ${order.accountMask}` },
    ],
  }
}

function fromRace(race: Race): ActivityItem {
  return {
    // One plan can be signed more than once.
    id: `${race.raceId} ${race.executedHash}`,
    kind: 'swap',
    title: `${race.tokenIn} to ${race.tokenOut}`,
    detail: race.winner === null ? 'Swap' : 'Swap, found by an agent',
    amount: race.sizeUsd === null ? '' : `$${race.sizeUsd.toFixed(2)}`,
    at: race.startedAt,
    ...(race.executedHash === null ? {} : { hash: race.executedHash }),
    rows: [
      { label: 'You swapped', value: race.tokenIn },
      { label: 'You got', value: race.tokenOut },
      ...(race.sizeUsd === null ? [] : [{ label: 'Worth', value: `$${race.sizeUsd.toFixed(2)}` }]),
    ],
  }
}

/** Off-ramps, and the swaps that came out of the chat and went through. */
export async function loadActivity(
  api: Pick<MoneyApi, 'orders' | 'races'>,
  account: string | undefined
): Promise<ActivityItem[]> {
  const [orders, races] = await Promise.all([
    api.orders(),
    account === undefined ? [] : api.races(account),
  ])
  return [
    ...orders.map(fromOrder),
    ...races.filter((race) => race.executedHash !== null && race.executedOk).map(fromRace),
  ].sort((a, b) => b.at.localeCompare(a.at))
}
