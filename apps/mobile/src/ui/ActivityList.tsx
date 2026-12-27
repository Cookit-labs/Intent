import type { ActivityItem } from '../money/activity'

import { CoinPair } from './Coin'
import { ICONS } from './Icon'
import { Row } from './Row'

export function ActivityList({ items }: { items: ActivityItem[] }) {
  return items.map((item) => {
    const [from, to] = item.kind === 'swap' ? item.title.split(' to ') : []
    return (
      <Row
        key={item.id}
        {...(from !== undefined && to !== undefined
          ? { leading: <CoinPair from={from} to={to} /> }
          : { icon: ICONS.bank })}
        title={item.title}
        detail={[item.kind === 'swap' ? 'Swap' : item.detail, day(item.at)]
          .filter((part) => part !== '')
          .join(' · ')}
        end={item.amount}
      />
    )
  })
}

function day(at: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
