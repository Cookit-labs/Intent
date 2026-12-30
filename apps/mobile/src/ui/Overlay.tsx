import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { BackHandler, Modal, Platform, StyleSheet, View } from 'react-native'

import { createOverlays } from './overlays'

const overlays = createOverlays<ReactNode>()

/** Holds the screens, and draws over them whatever an Overlay asks for. */
export function OverlayHost({ children }: { children: ReactNode }) {
  const open = useSyncExternalStore(overlays.listen, overlays.all)
  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        importantForAccessibility={open.length > 0 ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {open.map(([id, node]) => (
        <View key={id} style={StyleSheet.absoluteFill}>
          {node}
        </View>
      ))}
    </View>
  )
}

interface Props {
  onBack: () => void
  children: ReactNode
}

/** Over the whole screen. Android's modal hears of the keyboard seconds late, so there it's drawn in the app's own window. */
export function Overlay(props: Props) {
  return Platform.OS === 'android' ? <InWindow {...props} /> : <InModal {...props} />
}

function InModal({ onBack, children }: Props) {
  return (
    <Modal transparent animationType="none" onRequestClose={onBack}>
      {children}
    </Modal>
  )
}

function InWindow({ onBack, children }: Props) {
  const id = useId()
  const back = useRef(onBack)

  useLayoutEffect(() => {
    back.current = onBack
    overlays.put(id, children)
  }, [id, onBack, children])

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      back.current()
      return true
    })
    return () => {
      listener.remove()
      overlays.remove(id)
    }
  }, [id])

  return null
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
