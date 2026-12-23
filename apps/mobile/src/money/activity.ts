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
  }
}

function fromRace(race: Race): ActivityItem {
  return {
    id: race.raceId,
    kind: 'swap',
    title: `${race.tokenIn} to ${race.tokenOut}`,
    detail: race.winner === null ? 'Swap' : 'Swap, found by an agent',
    amount: race.sizeUsd === null ? '' : `$${race.sizeUsd.toFixed(2)}`,
    at: race.startedAt,
  }
}

/** Off-ramps, and the swaps that came out of the chat. A race nobody signed isn't activity. */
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
    ...races.filter((race) => race.executedHash !== null).map(fromRace),
  ].sort((a, b) => b.at.localeCompare(a.at))
}
