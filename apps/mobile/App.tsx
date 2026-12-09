import type { ChainSlug } from '@intent/types'
import { StatusBar } from 'expo-status-bar'
import { StyleSheet, Text, View } from 'react-native'

const CHAIN: ChainSlug = 'stellar'

export default function App() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Intent</Text>
      <Text style={styles.line}>a neobank you can talk to.</Text>
      <Text style={styles.note}>
        Mobile beta, built on {CHAIN === 'stellar' ? 'Stellar' : CHAIN}.
      </Text>
      <StatusBar style="light" />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#3f44a7',
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  title: {
    color: '#ffffff',
    fontSize: 40,
    fontWeight: '600',
  },
  line: {
    color: '#ffffff',
    fontSize: 22,
    marginTop: 8,
  },
  note: {
    color: '#e2e3fa',
    fontSize: 14,
    marginTop: 24,
  },
})
