import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadText } from './download'

const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:test-url')
const revokeObjectURL = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  createObjectURL.mockClear()
  revokeObjectURL.mockClear()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('downloadText', () => {
  it('clicks a temporary link to the JSON blob and revokes the URL only afterwards', async () => {
    const calls: string[] = []
    const links: HTMLAnchorElement[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      links.push(this)
      calls.push('click')
    })
    revokeObjectURL.mockImplementation(() => calls.push('revoke'))

    downloadText('copia.json', '{"a":1}')

    const link = links[0]
    expect(link?.download).toBe('copia.json')
    expect(link?.getAttribute('href')).toBe('blob:test-url')
    const blob = createObjectURL.mock.calls[0]?.[0]
    expect(blob?.type).toBe('application/json')
    expect(await blob?.text()).toBe('{"a":1}')
    expect(revokeObjectURL).not.toHaveBeenCalled()
    expect(document.querySelector('a[download]')).toBeNull()

    await vi.runAllTimersAsync()

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-url')
    expect(calls).toEqual(['click', 'revoke'])
  })
})
