import { describe, expect, it } from 'vitest'
import { collidingNumber, formatNumber, type NumberFormat, nextNumber } from './numbering.ts'

const withYear: NumberFormat = { prefix: 'RE', withYear: true, counterDigits: 4 }
const withoutYear: NumberFormat = { prefix: 'RE', withYear: false, counterDigits: 4 }

describe('a number', () => {
  it('is made of prefix, year and counter', () => {
    expect(formatNumber(withYear, 2026, 1)).toBe('RE-2026-0001')
    expect(formatNumber({ ...withYear, prefix: 'LB' }, 2026, 1)).toBe('LB-2026-0001')
  })

  it('leaves the year out when the format has none', () => {
    expect(formatNumber(withoutYear, 2026, 17)).toBe('RE-0017')
  })

  it('leaves the prefix out when the format has none', () => {
    expect(formatNumber({ ...withYear, prefix: '' }, 2026, 17)).toBe('2026-0017')
    expect(formatNumber({ ...withoutYear, prefix: '' }, 2026, 17)).toBe('0017')
  })

  it('pads the counter to the digits of the format and never cuts it', () => {
    expect(formatNumber({ ...withYear, counterDigits: 6 }, 2026, 42)).toBe('RE-2026-000042')
    expect(formatNumber({ ...withYear, counterDigits: 1 }, 2026, 42)).toBe('RE-2026-42')
    expect(formatNumber(withYear, 2026, 12345)).toBe('RE-2026-12345')
  })
})

describe('the next number of a range', () => {
  it('starts at 1 and counts on from the last counter', () => {
    expect(nextNumber(withYear, {}, 2026)).toEqual({
      number: 'RE-2026-0001',
      series: 2026,
      counter: 1,
    })
    expect(nextNumber(withYear, { 2026: 41 }, 2026)).toMatchObject({
      number: 'RE-2026-0042',
      counter: 42,
    })
  })

  it('takes the year from the document date and restarts in a new year', () => {
    const counters = { 2026: 41 }

    expect(nextNumber(withYear, counters, 2027)).toEqual({
      number: 'RE-2027-0001',
      series: 2027,
      counter: 1,
    })
  })

  it('does not restart in a new year when the format has no year', () => {
    const first = nextNumber(withoutYear, {}, 2026)
    const next = nextNumber(withoutYear, { [first.series]: 41 }, 2027)

    expect(first).toMatchObject({ number: 'RE-0001', counter: 1 })
    expect(next).toMatchObject({ number: 'RE-0042', counter: 42, series: first.series })
  })

  it('counts a format without year apart from the years of a format with one', () => {
    expect(nextNumber(withoutYear, { 2026: 41 }, 2026)).toMatchObject({ number: 'RE-0001' })
  })
})

describe('a format or start value that could repeat an existing number', () => {
  const existing = ['RE-2026-0001', 'RE-2026-0002', 'RE-2026-0007']
  const collision = (format: NumberFormat, nextCounter: number, year = 2026) =>
    collidingNumber(format, { year, nextCounter }, existing)

  it('is a start value at or below a counter of the year', () => {
    expect(collision(withYear, 7)).toBe('RE-2026-0007')
    expect(collision(withYear, 1)).toBe('RE-2026-0001')
  })

  it('is not a start value above every counter of the year', () => {
    expect(collision(withYear, 8)).toBeUndefined()
    expect(collision(withYear, 500)).toBeUndefined()
  })

  it('is not a number of a past year: the year of a new number is never a past one', () => {
    expect(collision(withYear, 1, 2027)).toBeUndefined()
  })

  it('is a number of a year still to come, whose counter will start at 1', () => {
    expect(collidingNumber(withYear, { year: 2026, nextCounter: 100 }, ['RE-2027-0003'])).toBe(
      'RE-2027-0003',
    )
  })

  it('is not a number under another prefix', () => {
    expect(collision({ ...withYear, prefix: 'INV' }, 1)).toBeUndefined()
    expect(collision({ ...withYear, prefix: 'R' }, 1)).toBeUndefined()
    expect(collision({ ...withYear, prefix: 'RE.' }, 1)).toBeUndefined()
  })

  it('is not a number with other digits, unless the counter outgrows the padding', () => {
    const sixDigits = { ...withYear, counterDigits: 6 }
    const twoDigits = { ...withYear, counterDigits: 2 }

    expect(collision(sixDigits, 1)).toBeUndefined()
    expect(collision(twoDigits, 1)).toBeUndefined()
    // RE-2026-12345 is written the same with 4 and with 2 digits.
    expect(collidingNumber(twoDigits, { year: 2026, nextCounter: 1 }, ['RE-2026-12345'])).toBe(
      'RE-2026-12345',
    )
  })

  it('is a format without year whose prefix and counter spell an existing number', () => {
    const spelled = { prefix: 'RE-2026', withYear: false, counterDigits: 4 }

    expect(collision(spelled, 1)).toBe('RE-2026-0001')
    expect(collision(spelled, 8)).toBeUndefined()
    expect(collision(withoutYear, 1)).toBeUndefined()
  })

  it('is, without year, a start value at or below an existing counter in any year', () => {
    const numbers = ['RE-0005']

    expect(collidingNumber(withoutYear, { year: 2030, nextCounter: 5 }, numbers)).toBe('RE-0005')
    expect(collidingNumber(withoutYear, { year: 2030, nextCounter: 6 }, numbers)).toBeUndefined()
  })
})
