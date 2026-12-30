/** What is drawn over the screens, oldest first. */
export function createOverlays<T>() {
  let entries: ReadonlyArray<readonly [string, T]> = []
  const listeners = new Set<() => void>()
  const change = (next: typeof entries) => {
    entries = next
    listeners.forEach((listener) => listener())
  }
  return {
    all: () => entries,
    put: (id: string, value: T) => {
      change(
        entries.some(([known]) => known === id)
          ? entries.map((entry) => (entry[0] === id ? ([id, value] as const) : entry))
          : [...entries, [id, value] as const]
      )
    },
    remove: (id: string) => {
      change(entries.filter(([known]) => known !== id))
    },
    listen: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
