import { Platform } from 'react-native'

/** Whose account this phone keeps passkeys in. */
export const CLOUD = Platform.OS === 'ios' ? 'Apple' : 'Google'
