import { Link } from '../ui/Link'

import { SAMPLES, type Sample } from './account'

import { PREVIEW, setSample, useSample } from '.'

const NAMES: Record<Sample, string> = {
  new: 'new account',
  funded: 'with money',
  protected: 'with money and a recovery device',
}

/** Steps through the states Home can be in. Never shown in a build of the app. */
export function SampleSwitch({ onChange }: { onChange: () => void }) {
  const sample = useSample()
  if (!PREVIEW) return null
  return (
    <Link
      label={`Sample data: ${NAMES[sample]}. Tap to change`}
      onPress={() => {
        setSample(SAMPLES[(SAMPLES.indexOf(sample) + 1) % SAMPLES.length] ?? 'new')
        onChange()
      }}
    />
  )
}
