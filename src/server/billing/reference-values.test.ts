import { describe, expect, it } from 'vitest'
import { fictional } from '../../../test/support/fictional-jurisdiction.ts'
import { germany } from '../jurisdiction/germany.ts'
import { referenceValueOn, shippedBeside } from './reference-values.ts'

const levyRate = fictional.vatRate
const officialPrice = fictional.statutoryCostBases[0]?.values ?? levyRate

describe('a Reference Value dated from a day', () => {
  it('holds from its day until the next one begins', () => {
    expect(referenceValueOn(levyRate, [], '2026-01-01')).toEqual({ value: 1000, overrideId: null })
    expect(referenceValueOn(levyRate, [], '2026-12-31')).toEqual({ value: 1000, overrideId: null })
    expect(referenceValueOn(levyRate, [], '2027-01-01')).toEqual({ value: 1250, overrideId: null })
  })

  it('is missing before the first shipped value', () => {
    expect(referenceValueOn(levyRate, [], '2025-12-31')).toBeUndefined()
  })
})

describe('a Reference Value dated by calendar year', () => {
  it('holds for its year and no other: there is no fallback to another year', () => {
    expect(referenceValueOn(officialPrice, [], '2026-07-15')).toEqual({
      value: 2500,
      overrideId: null,
    })
    expect(referenceValueOn(officialPrice, [], '2027-01-01')).toBeUndefined()
    expect(referenceValueOn(officialPrice, [], '2025-12-31')).toBeUndefined()
  })
})

describe('an Override', () => {
  const series = levyRate.key

  it('replaces the shipped value from its day on', () => {
    const overrides = [{ id: 'o1', series, validFrom: '2026-07-01', value: 800 }]

    expect(referenceValueOn(levyRate, overrides, '2026-06-30')).toEqual({
      value: 1000,
      overrideId: null,
    })
    expect(referenceValueOn(levyRate, overrides, '2026-07-01')).toEqual({
      value: 800,
      overrideId: 'o1',
    })
  })

  it('keeps winning when the release ships a value for a later day', () => {
    const overrides = [{ id: 'o1', series, validFrom: '2026-07-01', value: 800 }]

    expect(referenceValueOn(levyRate, overrides, '2027-03-01')).toEqual({
      value: 800,
      overrideId: 'o1',
    })
  })

  it('fills in a missing value', () => {
    const overrides = [{ id: 'o1', series, validFrom: '2025-01-01', value: 900 }]

    expect(referenceValueOn(levyRate, overrides, '2025-06-01')).toEqual({
      value: 900,
      overrideId: 'o1',
    })
  })

  it('gives way to a later Override', () => {
    const overrides = [
      { id: 'o1', series, validFrom: '2026-07-01', value: 800 },
      { id: 'o2', series, validFrom: '2026-10-01', value: 700 },
    ]

    expect(referenceValueOn(levyRate, overrides, '2026-09-30')?.overrideId).toBe('o1')
    expect(referenceValueOn(levyRate, overrides, '2026-10-01')?.overrideId).toBe('o2')
  })

  it('of another series changes nothing', () => {
    const overrides = [{ id: 'o1', series: 'retentionInvoice', validFrom: '2026-01-01', value: 3 }]

    expect(referenceValueOn(levyRate, overrides, '2026-07-01')).toEqual({
      value: 1000,
      overrideId: null,
    })
  })

  it('of a calendar year holds for that year only', () => {
    const overrides = [
      { id: 'o1', series: officialPrice.key, validFrom: '2027-01-01', value: 2600 },
    ]

    expect(referenceValueOn(officialPrice, overrides, '2027-12-31')).toEqual({
      value: 2600,
      overrideId: 'o1',
    })
    expect(referenceValueOn(officialPrice, overrides, '2028-01-01')).toBeUndefined()
    expect(referenceValueOn(officialPrice, overrides, '2026-05-01')?.overrideId).toBeNull()
  })

  describe('beside the shipped values', () => {
    it('shows the value it replaces', () => {
      const override = { id: 'o1', series: 'vatRate', validFrom: '2026-07-01', value: 1900 }

      expect(shippedBeside(germany.vatRate, override, [override])).toEqual({
        shipped: [{ validFrom: '2026-07-01', value: 1900 }],
        differs: false,
      })
    })

    it('shows that nothing was shipped where it fills in a missing value', () => {
      const override = { id: 'o1', series: officialPrice.key, validFrom: '2027-01-01', value: 2600 }

      expect(shippedBeside(officialPrice, override, [override])).toEqual({
        shipped: [{ validFrom: '2027-01-01', value: null }],
        differs: true,
      })
    })

    it('shows every shipped value it keeps winning over, and that they differ', () => {
      const override = { id: 'o1', series, validFrom: '2025-07-01', value: 1000 }

      expect(shippedBeside(levyRate, override, [override])).toEqual({
        shipped: [
          { validFrom: '2025-07-01', value: null },
          { validFrom: '2026-01-01', value: 1000 },
          { validFrom: '2027-01-01', value: 1250 },
        ],
        differs: true,
      })
    })

    it('ends where the next Override begins', () => {
      const override = { id: 'o1', series, validFrom: '2026-07-01', value: 1000 }
      const next = { id: 'o2', series, validFrom: '2027-01-01', value: 1100 }

      expect(shippedBeside(levyRate, override, [override, next])).toEqual({
        shipped: [{ validFrom: '2026-07-01', value: 1000 }],
        differs: false,
      })
    })
  })
})
