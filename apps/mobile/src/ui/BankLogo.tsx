import { Image, StyleSheet } from 'react-native'

import b011 from '../../assets/banks/011.webp'
import b023 from '../../assets/banks/023.webp'
import b030 from '../../assets/banks/030.webp'
import b032 from '../../assets/banks/032.webp'
import b033 from '../../assets/banks/033.webp'
import b035 from '../../assets/banks/035.webp'
import b039 from '../../assets/banks/039.webp'
import b044 from '../../assets/banks/044.webp'
import b050 from '../../assets/banks/050.webp'
import b057 from '../../assets/banks/057.webp'
import b058 from '../../assets/banks/058.webp'
import b060002 from '../../assets/banks/060002.webp'
import b060004 from '../../assets/banks/060004.webp'
import b063 from '../../assets/banks/063.webp'
import b068 from '../../assets/banks/068.webp'
import b070 from '../../assets/banks/070.webp'
import b076 from '../../assets/banks/076.webp'
import b082 from '../../assets/banks/082.webp'
import b090267 from '../../assets/banks/090267.webp'
import b090286 from '../../assets/banks/090286.webp'
import b090405 from '../../assets/banks/090405.webp'
import b100 from '../../assets/banks/100.webp'
import b100004 from '../../assets/banks/100004.webp'
import b100033 from '../../assets/banks/100033.webp'
import b100039 from '../../assets/banks/100039.webp'
import b101 from '../../assets/banks/101.webp'
import b214 from '../../assets/banks/214.webp'
import b215 from '../../assets/banks/215.webp'
import b232 from '../../assets/banks/232.webp'
import b301 from '../../assets/banks/301.webp'
import b501 from '../../assets/banks/501.webp'
import b502 from '../../assets/banks/502.webp'
import { BANKS } from '../money/banks'

import { IconCircle, ICONS } from './Icon'

const LOGOS: Record<string, typeof b044> = {
  '011': b011,
  '023': b023,
  '030': b030,
  '032': b032,
  '033': b033,
  '035': b035,
  '039': b039,
  '044': b044,
  '050': b050,
  '057': b057,
  '058': b058,
  '060002': b060002,
  '060004': b060004,
  '063': b063,
  '068': b068,
  '070': b070,
  '076': b076,
  '082': b082,
  '090267': b090267,
  '090286': b090286,
  '090405': b090405,
  '100': b100,
  '100004': b100004,
  '100033': b100033,
  '100039': b100039,
  '101': b101,
  '214': b214,
  '215': b215,
  '232': b232,
  '301': b301,
  '501': b501,
  '502': b502,
}

/** A bank's own logo, by its code or, for an order that only has one, its name. */
export function BankLogo({
  code,
  name,
  size = 46,
}: {
  code?: string
  name: string
  size?: number
}) {
  const logo = LOGOS[code ?? BANKS.find((bank) => bank.name === name)?.code ?? '']
  if (logo === undefined) return <IconCircle d={ICONS.bank} size={size} />
  return (
    <Image
      source={logo}
      accessible={false}
      resizeMode="contain"
      style={[styles.logo, { width: size, height: size, borderRadius: size / 2 }]}
    />
  )
}

const styles = StyleSheet.create({ logo: { backgroundColor: '#ffffff' } })
