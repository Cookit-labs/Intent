declare module '*.webp' {
  import type { ImageSourcePropType } from 'react-native'

  const source: ImageSourcePropType
  export default source
}

declare module '*.m4a' {
  const source: number
  export default source
}
