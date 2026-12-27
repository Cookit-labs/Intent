import { createAvatar } from '@dicebear/core'
import * as pixelArt from '@dicebear/pixel-art'
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

/** Tints of the brand, in the web app's order, so an agent looks the same in both. */
const BACKDROPS = ['c9cbf5', 'e2e3fa', 'd9dbfa', 'b6b9f0', 'dcd6f7', 'cfd8f6']

/** FNV-1a, as in `apps/dapp/lib/agents/persona.ts`. */
function hash(key: string): number {
  let value = 0x811c9dc5
  for (let i = 0; i < key.length; i += 1) {
    value ^= key.charCodeAt(i)
    value = Math.imul(value, 0x01000193) >>> 0
  }
  return value
}

/** An agent's pixel character, drawn on the phone from its key. */
export function Avatar({ agent, faded = false }: { agent: string; faded?: boolean }) {
  const xml = useMemo(
    () =>
      createAvatar(pixelArt, {
        seed: agent,
        backgroundColor: [BACKDROPS[hash(agent) % BACKDROPS.length]],
      })
        .toString()
        // Licence text, which the drawing library doesn't know how to skip.
        .replace(/<metadata[\s\S]*?<\/metadata>/, ''),
    [agent]
  )
  return (
    <View accessible={false} style={[styles.round, { opacity: faded ? 0.5 : 1 }]}>
      <SvgXml xml={xml} width={40} height={40} />
    </View>
  )
}

const styles = StyleSheet.create({
  round: { width: 40, height: 40, borderRadius: 20, overflow: 'hidden' },
})
