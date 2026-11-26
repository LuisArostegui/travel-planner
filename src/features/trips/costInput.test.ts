import { describe, expect, it } from 'vitest'
import { costInputValue, parseCostInput } from './costInput'

describe('parseCostInput', () => {
  it('reads empty as no cost, which is not 0', () => {
    expect(parseCostInput('', 2)).toEqual({ ok: true, cost: undefined })
    expect(parseCostInput('   ', 2)).toEqual({ ok: true, cost: undefined })
    expect(parseCostInput('0', 2)).toEqual({ ok: true, cost: 0 })
  })

  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12,50', 1250],
    ['12.50', 1250],
    [' 7,05 ', 705],
    ['0,99', 99],
    ['1.234', 123400],
    ['1.234,56', 123456],
    ['12 345', 1234500],
    ['1 234 567,89', 123456789],
    ['\u00a01\u00a0234,5 ', 123450],
    ['1.234.567', 123456700],
  ])('reads %j as %i minor units', (text, cost) => {
    expect(parseCostInput(text, 2)).toEqual({ ok: true, cost })
  })

  it('uses the minor unit of the currency', () => {
    expect(parseCostInput('1500', 0)).toEqual({ ok: true, cost: 1500 })
    expect(parseCostInput('12,5', 0)).toEqual({ ok: false, error: 'costDecimals' })
  })

  it.each(['-5', '-0,50', '−3'])('rejects the negative %j', (text) => {
    expect(parseCostInput(text, 2)).toEqual({ ok: false, error: 'costNegative' })
  })

  it.each([
    'abc',
    '12€',
    '1,2,3',
    ',50',
    '12,',
    '1e3',
    '0x10',
    '12..5',
    '1.23.4',
    '12 50',
    '1 2345',
    '12 345.6',
  ])('rejects the non-number %j', (text) => {
    expect(parseCostInput(text, 2)).toEqual({ ok: false, error: 'costInvalid' })
  })

  it('rejects more decimals than the currency has', () => {
    expect(parseCostInput('12,345', 2)).toEqual({ ok: false, error: 'costDecimals' })
  })

  it('rejects amounts too large to add up safely', () => {
    expect(parseCostInput('9999999999', 2)).toEqual({ ok: true, cost: 999999999900 })
    expect(parseCostInput('10000000000', 2)).toEqual({ ok: false, error: 'costTooHigh' })
  })
})

describe('costInputValue', () => {
  it('writes minor units back with a decimal comma, and nothing for no cost', () => {
    expect(costInputValue(undefined, 2)).toBe('')
    expect(costInputValue(0, 2)).toBe('0')
    expect(costInputValue(1200, 2)).toBe('12')
    expect(costInputValue(1250, 2)).toBe('12,50')
    expect(costInputValue(705, 2)).toBe('7,05')
    expect(costInputValue(1500, 0)).toBe('1500')
  })

  it('round-trips through parseCostInput', () => {
    for (const cost of [0, 1, 99, 1200, 123456]) {
      expect(parseCostInput(costInputValue(cost, 2), 2)).toEqual({ ok: true, cost })
    }
  })
})
