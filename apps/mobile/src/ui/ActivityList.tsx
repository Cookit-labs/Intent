import type { ActivityItem } from '../money/activity'

import { ICONS } from './Icon'
import { Row } from './Row'

const ICON = { swap: ICONS.swap, offramp: ICONS.bank }

export function ActivityList({ items }: { items: ActivityItem[] }) {
  return items.map((item) => (
    <Row
      key={item.id}
      icon={ICON[item.kind]}
      title={item.title}
      detail={[item.detail, day(item.at)].filter((part) => part !== '').join(' · ')}
      end={item.amount}
    />
  ))
}

function day(at: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
