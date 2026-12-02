import { useEffect, useState } from 'react'
import { localIsoDate, type IsoDate, type LocalTime } from '../domain'

export type ClockGranularity = 'day' | 'minute'

export interface Now {
  date: IsoDate
  time: LocalTime
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function readNow(now: Date): Now {
  return { date: localIsoDate(now), time: `${pad(now.getHours())}:${pad(now.getMinutes())}` }
}

/**
 * The device's local date and time, kept current. Re-reads the clock at each minute boundary,
 * when the app becomes visible again and when the connection returns. With `'day'`, the state
 * only changes when the date does, so the host does not re-render every minute.
 */
export function useNow(granularity: ClockGranularity): Now {
  const [now, setNow] = useState<Now>(() => readNow(new Date()))

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined

    // One clock reading both updates the state and aims the next tick, so a minute boundary
    // between two readings cannot leave the state a minute behind until the following tick.
    function tick() {
      clearTimeout(timer)
      const current = new Date()
      const next = readNow(current)
      setNow((prev) =>
        prev.date === next.date && (granularity === 'day' || prev.time === next.time) ? prev : next,
      )
      const untilNextMinute = 60_000 - (current.getSeconds() * 1000 + current.getMilliseconds())
      timer = setTimeout(tick, untilNextMinute)
    }

    function onReturn() {
      if (document.visibilityState === 'visible') tick()
    }

    tick()
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('online', tick)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('online', tick)
    }
  }, [granularity])

  return now
}
