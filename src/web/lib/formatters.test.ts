import { describe, expect, it } from 'vitest'
import { formatters } from './formatters.ts'

// `Intl` separates a number from its currency with a no-break space.
const plain = (text: string) => text.replace(/[  ]/g, ' ')

describe('how the UI writes values', () => {
  const german = formatters({ language: 'de', timeZone: 'Europe/Berlin', currency: 'EUR' })
  const english = formatters({ language: 'en', timeZone: 'Europe/Berlin', currency: 'EUR' })

  it('writes money in the language of the User', () => {
    expect(plain(german.money(123456))).toBe('1.234,56 €')
    expect(plain(english.money(123456))).toBe('€1,234.56')
  })

  it('writes a unit price with its cents and up to 4 decimals', () => {
    expect(plain(german.price('0.4567'))).toBe('0,4567 €')
    expect(plain(english.price('0.4567'))).toBe('€0.4567')
    expect(plain(english.price('0.45'))).toBe('€0.45')
  })

  it('writes money in the currency of the Jurisdiction, and names none of its own while that is unknown', () => {
    const elsewhere = formatters({ language: 'en', timeZone: 'Europe/Berlin', currency: 'CHF' })
    const unknown = formatters({ language: 'en', timeZone: 'Europe/Berlin', currency: undefined })

    expect(plain(elsewhere.money(123456))).toBe('CHF 1,234.56')
    expect(unknown.money(123456)).toBe('1,234.56')
    expect(unknown.price('0.4567')).toBe('0.4567')
  })

  it('writes quantities and readings with 3 decimals', () => {
    expect(german.kwh('1234.5')).toBe('1.234,500')
    expect(english.kwh('1234.5')).toBe('1,234.500')
    expect(german.reading(1500)).toBe('1,500')
    expect(english.reading(1500)).toBe('1.500')
  })

  it('writes a rate as a percentage', () => {
    expect(plain(german.rate(1900))).toBe('19 %')
    expect(english.rate(1900)).toBe('19%')
  })

  it('writes a calendar day whatever the time zone', () => {
    expect(german.day('2026-03-01')).toBe('01.03.2026')
    expect(english.day('2026-03-01')).toBe('Mar 1, 2026')
  })

  it('writes a time in the time zone of the instance', () => {
    // 23:30 UTC is half past midnight of the next day in Berlin.
    expect(plain(german.time('2026-03-01T23:30:00Z'))).toBe('02.03.2026, 00:30')
    expect(plain(english.time('2026-03-01T23:30:00Z'))).toBe('Mar 2, 2026, 12:30 AM')
  })
})
