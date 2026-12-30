import { useState } from 'react'
import { ScrollView, StyleSheet } from 'react-native'

import type { ActivityItem } from '../money/activity'

import { BankLogo } from './BankLogo'
import { Button } from './Button'
import { Coin, CoinPair } from './Coin'
import { Details } from './Details'
import { Row } from './Row'
import { Sheet } from './Sheet'
import { txRows } from './explore'

export function ActivityList({ items }: { items: ActivityItem[] }) {
  const [shown, setShown] = useState<ActivityItem>()
  return (
    <>
      {items.map((item) => {
        const [from, to] = item.kind === 'swap' ? item.title.split(' to ') : []
        return (
          <Row
            key={item.id}
            leading={
              from !== undefined && to !== undefined ? (
                <CoinPair from={from} to={to} />
              ) : item.coin !== undefined ? (
                <Coin code={item.coin} size={46} />
              ) : (
                <BankLogo name={item.bank ?? ''} />
              )
            }
            title={item.title}
            detail={[item.kind === 'swap' ? 'Swap' : item.detail, day(item.at)]
              .filter((part) => part !== '')
              .join(' · ')}
            end={item.amount}
            onPress={() => setShown(item)}
          />
        )
      })}
      {shown === undefined ? null : (
        <Sheet title={shown.title} onClose={() => setShown(undefined)}>
          {(leave) => (
            <ScrollView contentContainerStyle={styles.sheet}>
              <Details
                rows={[
                  ...shown.rows.filter(({ value }) => value !== ''),
                  { label: 'Time', value: time(shown.at) },
                  ...txRows(shown.hash),
                ].filter(({ value }) => value !== '')}
              />
              <Button label="Close" onPress={() => leave(() => setShown(undefined))} />
            </ScrollView>
          )}
        </Sheet>
      )}
    </>
  )
}

function day(at: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function time(at: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

const styles = StyleSheet.create({ sheet: { gap: 18, paddingHorizontal: 20, paddingBottom: 6 } })
