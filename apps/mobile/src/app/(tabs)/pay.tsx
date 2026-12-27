import { router, type Href } from 'expo-router'

import { ICONS } from '../../ui/Icon'
import { Row } from '../../ui/Row'
import { Screen } from '../../ui/Screen'
import { Headline } from '../../ui/Text'

const WAYS: { title: string; detail: string; icon: string; href: Href }[] = [
  {
    title: 'Send',
    detail: 'To a Stellar address, a .xlm name or an Intent account',
    icon: ICONS.send,
    href: '/send',
  },
  { title: 'Swap', detail: 'Turn XLM or another token into USDC', icon: ICONS.swap, href: '/swap' },
  { title: 'Off-ramp', detail: 'USDC to a Nigerian bank', icon: ICONS.bank, href: '/off-ramp' },
  { title: 'Bills', detail: 'Coming soon', icon: ICONS.bills, href: '/bills' },
  { title: 'Airtime', detail: 'Coming soon', icon: ICONS.phone, href: '/airtime' },
]

export default function Pay() {
  return (
    <Screen tab>
      <Headline light="move your money" bold="anywhere." />
      {WAYS.map(({ href, ...way }) => (
        <Row key={way.title} {...way} onPress={() => router.push(href)} />
      ))}
    </Screen>
  )
}
