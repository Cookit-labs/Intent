import { isRunningInExpoGo } from 'expo'
import { getInitialURL } from 'expo-linking'
import { getItem, setItem } from 'expo-secure-store'
import { useSyncExternalStore } from 'react'

import { Problem } from '../account/errors'
import type { PasskeyDevice } from '../account/flow'

import { sampleAssertion, sampleRegistration, SAMPLES, type Sample } from './account'

/**
 * Whether the app runs on a made-up account with a pretend face unlock. Only in development and only
 * inside Expo Go, where a passkey can't work, so no build of the app can ever skip the real one.
 */
export const PREVIEW = __DEV__ && isRunningInExpoGo()

/**
 * Whether to begin at the onboarding, as if the app had just been installed. A link straight to a
 * screen keeps the sample account signed in.
 */
export async function beginsAgain(): Promise<boolean> {
  if (!PREVIEW) return false
  const url = await getInitialURL().catch(() => null)
  return !/\/--\/./.test(url ?? '')
}

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const KEY = 'intent.sample'
let sample: Sample = PREVIEW ? (SAMPLES.find((name) => name === getItem(KEY)) ?? 'new') : 'new'
export const currentSample = () => sample
export const useSample = () => useSyncExternalStore(subscribe, currentSample)
export function setSample(next: Sample) {
  sample = next
  setItem(KEY, next)
  changed()
}

export interface FaceRequest {
  done: () => void
  cancel: () => void
}
let request: FaceRequest | undefined
export const useFaceRequest = () => useSyncExternalStore(subscribe, () => request)

function askFace(): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (end: () => void) => () => {
      request = undefined
      changed()
      end()
    }
    request = {
      done: finish(resolve),
      cancel: finish(() => reject(new Problem('cancelled'))),
    }
    changed()
  })
}

// Signing in right after making the key is a second prompt on a real phone. Once is enough here.
let justMade = false

export const previewDevice: PasskeyDevice = {
  ensureReady: () => Promise.resolve(),
  async createMain() {
    await askFace()
    justMade = true
    return sampleRegistration('sample')
  },
  async createRecovery() {
    await askFace()
    setSample('protected')
    return sampleRegistration('sample-recovery')
  },
  async sign(_challenge, credentialId) {
    if (justMade) justMade = false
    else await askFace()
    return sampleAssertion(credentialId ?? 'sample')
  },
}
