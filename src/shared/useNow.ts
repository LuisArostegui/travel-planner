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

    function refresh() {
      const next = readNow(new Date())
      setNow((prev) =>
        prev.date === next.date && (granularity === 'day' || prev.time === next.time) ? prev : next,
      )
    }

    function schedule() {
      const current = new Date()
      const untilNextMinute = 60_000 - (current.getSeconds() * 1000 + current.getMilliseconds())
      timer = setTimeout(() => {
        refresh()
        schedule()
      }, untilNextMinute)
    }

    function onReturn() {
      if (document.visibilityState !== 'visible') return
      clearTimeout(timer)
      refresh()
      schedule()
    }

    function onOnline() {
      clearTimeout(timer)
      refresh()
      schedule()
    }

    refresh()
    schedule()
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('online', onOnline)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('online', onOnline)
    }
  }, [granularity])

  return now
}
