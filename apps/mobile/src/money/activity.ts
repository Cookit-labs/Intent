import { coins, naira } from './amount'
import type { MoneyApi, Order, OrderStatus, Race, Transfer } from './api'
import { shortAddress } from './recipient'

export interface ActivityItem {
  id: string
  kind: 'swap' | 'offramp' | 'in' | 'out'
  title: string
  detail: string
  amount: string
  /** ISO time, newest first. */
  at: string
  /** Set for an off-ramp. */
  bank?: string
  /** Set for money that came in or went out. */
  coin?: string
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

const signed = ({ direction, amount, code }: Transfer) =>
  `${direction === 'in' ? '+' : '-'}${coins(amount, code)}`

function fromTransfer(moved: Transfer): ActivityItem {
  const { id, direction, code, other, hash, at } = moved
  const isIn = direction === 'in'
  return {
    id,
    kind: direction,
    title: `${isIn ? 'Received' : 'Sent'} ${code}`,
    detail: other === '' ? 'Deposit' : `${isIn ? 'From' : 'To'} ${shortAddress(other)}`,
    amount: signed(moved),
    at,
    coin: code,
    hash,
    rows: [
      { label: isIn ? 'You got' : 'You sent', value: coins(moved.amount, code) },
      { label: isIn ? 'From' : 'To', value: other === '' ? '' : shortAddress(other) },
    ],
  }
}

/** One coin out and another in, in one transaction. */
function fromExchange(sold: Transfer, bought: Transfer): ActivityItem {
  return {
    id: sold.id,
    kind: 'swap',
    title: `${sold.code} to ${bought.code}`,
    detail: 'Swap',
    amount: signed(bought),
    at: sold.at,
    hash: sold.hash,
    rows: [
      { label: 'You swapped', value: coins(sold.amount, sold.code) },
      { label: 'You got', value: coins(bought.amount, bought.code) },
    ],
  }
}

function fromTransfers(transfers: Transfer[]): ActivityItem[] {
  const together = new Map<string, Transfer[]>()
  for (const moved of transfers) {
    together.set(moved.hash, [...(together.get(moved.hash) ?? []), moved])
  }
  return [...together.values()].flatMap((parts) => {
    const [sold, bought] = [
      parts.find(({ direction }) => direction === 'out'),
      parts.find(({ direction }) => direction === 'in'),
    ]
    return parts.length === 2 && sold !== undefined && bought !== undefined
      ? [fromExchange(sold, bought)]
      : parts.map(fromTransfer)
  })
}

/** Everything that happened in the account, newest first. */
export async function loadActivity(
  api: Pick<MoneyApi, 'orders' | 'races' | 'transfers'>,
  account: string | undefined
): Promise<ActivityItem[]> {
  const [orders, races, transfers] = await Promise.all([
    api.orders(),
    account === undefined ? [] : api.races(account),
    api.transfers(),
  ])
  const done = races.filter((race) => race.executedHash !== null && race.executedOk)
  // An off-ramp or an agent's swap also moves money. Those say more than the bare transfer does.
  const told = new Set([
    ...orders.map(({ paymentHash }) => paymentHash),
    ...done.map(({ executedHash }) => executedHash),
  ])
  const payouts = new Set(orders.map(({ depositAddress }) => depositAddress))
  return [
    ...orders.map(fromOrder),
    ...done.map(fromRace),
    ...fromTransfers(transfers.filter(({ hash, other }) => !told.has(hash) && !payouts.has(other))),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime() || 0)
}
