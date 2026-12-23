import { useCallback, useState } from 'react'

import { toProblem, type Problem } from './account/errors'

/** Runs one thing at a time and keeps what went wrong, for a button that turns into "Try again". */
export function useTask() {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem>()

  const run = useCallback((task: () => Promise<unknown>) => {
    setBusy(true)
    setProblem(undefined)
    task()
      .catch((e: unknown) => setProblem(toProblem(e)))
      .finally(() => setBusy(false))
  }, [])

  return { busy, problem, run }
}
