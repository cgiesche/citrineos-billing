import { describe, expect, it } from 'vitest'
import { dayBefore, dayOf, isDay, yearOf } from './days.ts'

describe('a calendar day', () => {
  it('is the day an instant falls on in the time zone of the instance, wherever it is read', () => {
    // 23:30 UTC on 31 December is already 1 January in Berlin, and still 31 December in New York.
    const instant = new Date('2026-12-31T23:30:00Z')

    expect(dayOf(instant, 'Europe/Berlin')).toBe('2027-01-01')
    expect(dayOf(instant, 'America/New_York')).toBe('2026-12-31')
  })

  it('is written YYYY-MM-DD and exists', () => {
    expect(isDay('2028-02-29')).toBe(true)
    expect(isDay('2026-02-30')).toBe(false)
    expect(isDay('31.12.2026')).toBe(false)
  })

  it('has a day before it, across months, years and leap days', () => {
    expect(dayBefore('2026-12-11')).toBe('2026-12-10')
    expect(dayBefore('2027-01-01')).toBe('2026-12-31')
    expect(dayBefore('2028-03-01')).toBe('2028-02-29')
  })

  it('lies in a calendar year', () => {
    expect(yearOf('2026-12-31')).toBe(2026)
  })
})
