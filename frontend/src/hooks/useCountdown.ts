import { useCallback, useEffect, useState } from 'react'

/** Counts whole seconds down to 0. */
export function useCountdown() {
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [secondsLeft, setSecondsLeft] = useState(0)

  useEffect(() => {
    if (endsAt === null) return
    const timer = setInterval(() => {
      // By the clock: browsers slow timers down in tabs that are not visible.
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      setSecondsLeft(left)
      if (left === 0) setEndsAt(null)
    }, 1000)
    return () => clearInterval(timer)
  }, [endsAt])

  const start = useCallback((seconds: number) => {
    setSecondsLeft(seconds)
    setEndsAt(seconds > 0 ? Date.now() + seconds * 1000 : null)
  }, [])

  return { secondsLeft, start }
}
