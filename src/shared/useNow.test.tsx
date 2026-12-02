import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNow } from './useNow'

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
}

beforeEach(() => {
  vi.useFakeTimers()
  setVisibility('visible')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useNow', () => {
  it('starts from the local clock', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 10, 15, 30))
    const { result } = renderHook(() => useNow('minute'))
    expect(result.current).toEqual({ date: '2026-06-01', time: '10:15' })
  })

  it('advances at the next minute', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 10, 15, 30))
    const { result } = renderHook(() => useNow('minute'))
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(result.current.time).toBe('10:16')
  })

  it('changes date at midnight', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 23, 59, 30))
    const { result } = renderHook(() => useNow('minute'))
    act(() => {
      vi.advanceTimersByTime(31_000)
    })
    expect(result.current).toEqual({ date: '2026-06-02', time: '00:00' })
  })

  it('re-reads the clock when the app becomes visible again', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 10, 15, 30))
    const { result } = renderHook(() => useNow('minute'))
    setVisibility('hidden')
    vi.setSystemTime(new Date(2026, 5, 1, 13, 15, 30))
    setVisibility('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(result.current).toEqual({ date: '2026-06-01', time: '13:15' })
  })

  it('re-reads the clock when the connection comes back', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 10, 15, 30))
    const { result } = renderHook(() => useNow('minute'))
    vi.setSystemTime(new Date(2026, 5, 1, 11, 2, 0))
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current.time).toBe('11:02')
  })

  it('day granularity ignores minutes and re-renders only when the date changes', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 10, 0, 30))
    let renders = 0
    renderHook(() => {
      renders += 1
      return useNow('day')
    })
    const afterMount = renders
    act(() => {
      vi.advanceTimersByTime(5 * 60_000)
    })
    expect(renders).toBe(afterMount)
    act(() => {
      vi.advanceTimersByTime(new Date(2026, 5, 1, 23, 59, 30).getTime() - Date.now())
    })
    expect(renders).toBe(afterMount)
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(renders).toBe(afterMount + 1)
  })

  it('removes its listeners and timer on unmount', () => {
    vi.setSystemTime(new Date(2026, 5, 1, 10, 15, 30))
    const { unmount } = renderHook(() => useNow('minute'))
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    unmount()
    expect(removeSpy).toHaveBeenCalledWith('online', expect.any(Function))
    expect(vi.getTimerCount()).toBe(0)
  })
})
