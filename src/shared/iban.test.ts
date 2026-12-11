import { describe, expect, it } from 'vitest'
import { isBic, isIban, normalizeIban } from './iban.ts'

describe('an IBAN', () => {
  it('is valid when its checksum holds', () => {
    // The example IBANs of the ISO 13616 registry.
    expect(isIban('DE89370400440532013000')).toBe(true)
    expect(isIban('AT611904300234573201')).toBe(true)
    expect(isIban('GB82WEST12345698765432')).toBe(true)
    expect(isIban('NL91ABNA0417164300')).toBe(true)
  })

  it('is refused when one digit is wrong or two are swapped', () => {
    expect(isIban('DE89370400440532013001')).toBe(false)
    expect(isIban('DE89370400440532010300')).toBe(false)
    expect(isIban('DE00370400440532013000')).toBe(false)
  })

  it('is refused when it is not shaped like one', () => {
    expect(isIban('')).toBe(false)
    expect(isIban('DE89')).toBe(false)
    expect(isIban('8937040044053201300000')).toBe(false)
    expect(isIban('DE89 3704 0044 0532 0130 00')).toBe(false)
    expect(isIban('DE8937040044053201300ä')).toBe(false)
  })

  it('is stored without spaces and in capitals, however it was typed', () => {
    expect(normalizeIban(' de89 3704 0044 0532 0130 00 ')).toBe('DE89370400440532013000')
    expect(isIban(normalizeIban('nl91 abna 0417 1643 00'))).toBe(true)
  })
})

describe('a BIC', () => {
  it('has 8 or 11 characters: bank, country, place and an optional branch', () => {
    expect(isBic('COBADEFFXXX')).toBe(true)
    expect(isBic('COBADEFF')).toBe(true)
    expect(isBic('COBADEF')).toBe(false)
    expect(isBic('C0BADEFF')).toBe(false)
    expect(isBic('COBADEFFXX')).toBe(false)
  })
})
