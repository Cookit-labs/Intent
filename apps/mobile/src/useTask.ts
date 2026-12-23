import { useCallback, useRef, useState } from 'react'

import { toProblem, type Problem } from './account/errors'

/**
 * Runs one thing at a time, ignoring a second while the first is going. Keeps what went wrong, for a
 * button that turns into "Try again".
 */
export function useTask() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem>()

  const run = useCallback((task: () => Promise<unknown>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setProblem(undefined)
    task()
      .catch((e: unknown) => setProblem(toProblem(e)))
      .finally(() => {
        running.current = false
        setBusy(false)
      })
  }, [])

  /** For when what was wrong has been edited. */
  const clear = useCallback(() => setProblem(undefined), [])

  return { busy, problem, run, clear }
}
