import { describe, expect, it } from 'vitest'
import { fictional } from '../../../test/support/fictional-jurisdiction.ts'
import { germany } from '../jurisdiction/germany.ts'
import {
  type CostBasis,
  methodChangeBlockedBy,
  methodOn,
  startsMethodValidity,
  valuationOn,
} from './cost-basis.ts'

const inGermany = { statutoryCostBases: germany.statutoryCostBases, overrides: [] }

const basis = (costBasis: Partial<CostBasis>): CostBasis => ({
  method: 'quantityOnly',
  changes: [],
  householdPrices: [],
  ...costBasis,
})

describe('the Cost Basis "quantity only"', () => {
  it('can always be valued, and has no price', () => {
    expect(valuationOn(basis({ method: 'quantityOnly' }), '2031-05-05', inGermany)).toEqual({
      method: 'quantityOnly',
      unitPriceE4: null,
      overrideId: null,
    })
  })
})

describe('the Cost Basis "household supplier price"', () => {
  const household = basis({
    method: 'householdSupplierPrice',
    householdPrices: [
      { validFrom: '2026-07-01', priceE4: 3890 },
      { validFrom: '2026-03-01', priceE4: 3612 },
    ],
  })

  it('values by the price in force on the start day: the latest one valid from that day or earlier', () => {
    expect(valuationOn(household, '2026-03-01', inGermany)).toMatchObject({ unitPriceE4: 3612 })
    expect(valuationOn(household, '2026-06-30', inGermany)).toMatchObject({ unitPriceE4: 3612 })
    expect(valuationOn(household, '2026-07-01', inGermany)).toEqual({
      method: 'householdSupplierPrice',
      unitPriceE4: 3890,
      overrideId: null,
    })
    expect(valuationOn(household, '2029-01-01', inGermany)).toMatchObject({ unitPriceE4: 3890 })
  })

  it('has no value before the first price, and none without a price', () => {
    expect(valuationOn(household, '2026-02-28', inGermany)).toBeUndefined()
    expect(
      valuationOn(basis({ method: 'householdSupplierPrice' }), '2026-07-01', inGermany),
    ).toBeUndefined()
  })
})

describe('the Cost Basis "Strompreispauschale"', () => {
  const flatRate = basis({ method: 'strompreispauschale' })

  it('values by the Reference Value of the calendar year of the start day: 0.34 EUR per kWh in 2026', () => {
    for (const day of ['2026-01-01', '2026-12-31']) {
      expect(valuationOn(flatRate, day, inGermany)).toEqual({
        method: 'strompreispauschale',
        unitPriceE4: 3400,
        overrideId: null,
      })
    }
  })

  it('has no value in a year nothing ships for: there is no fallback to another year', () => {
    expect(valuationOn(flatRate, '2027-01-01', inGermany)).toBeUndefined()
    expect(valuationOn(flatRate, '2025-12-31', inGermany)).toBeUndefined()
  })

  it('takes the value of an Override that fills the year', () => {
    const overrides = [
      { id: 'o1', series: 'strompreispauschale', validFrom: '2027-01-01', value: 3200 },
    ]

    expect(valuationOn(flatRate, '2027-06-01', { ...inGermany, overrides })).toEqual({
      method: 'strompreispauschale',
      unitPriceE4: 3200,
      overrideId: 'o1',
    })
    expect(valuationOn(flatRate, '2028-01-01', { ...inGermany, overrides })).toBeUndefined()
  })

  it('has no value under a Jurisdiction that does not know the method', () => {
    expect(
      valuationOn(flatRate, '2026-06-01', {
        statutoryCostBases: fictional.statutoryCostBases,
        overrides: [],
      }),
    ).toBeUndefined()
  })
})

describe('the Cost Basis method of a day', () => {
  const changing = basis({
    method: 'strompreispauschale',
    changes: [
      { validFrom: '2028-01-01', method: 'quantityOnly' },
      { validFrom: '2027-01-01', method: 'householdSupplierPrice' },
    ],
    householdPrices: [{ validFrom: '2026-01-01', priceE4: 3000 }],
  })

  it('is the one of the Assignment until a change begins, then that of the latest change', () => {
    expect(methodOn(changing, '2026-12-31')).toBe('strompreispauschale')
    expect(methodOn(changing, '2027-01-01')).toBe('householdSupplierPrice')
    expect(methodOn(changing, '2027-12-31')).toBe('householdSupplierPrice')
    expect(methodOn(changing, '2028-01-01')).toBe('quantityOnly')
  })

  it('decides the valuation of the day', () => {
    expect(valuationOn(changing, '2026-12-31', inGermany)).toMatchObject({ unitPriceE4: 3400 })
    expect(valuationOn(changing, '2027-01-01', inGermany)).toMatchObject({ unitPriceE4: 3000 })
    expect(valuationOn(changing, '2028-01-01', inGermany)).toMatchObject({ unitPriceE4: null })
  })
})

describe("the start of a method's validity", () => {
  const { lastDayOfReceiptPeriod } = germany.chargingReceipt

  it("is the Assignment's start, whatever day that is", () => {
    expect(startsMethodValidity('2026-05-17', '2026-05-17', lastDayOfReceiptPeriod)).toBe(true)
  })

  it('is a 1 January after it in Germany, and no other day', () => {
    expect(startsMethodValidity('2027-01-01', '2026-05-17', lastDayOfReceiptPeriod)).toBe(true)
    expect(startsMethodValidity('2030-01-01', '2026-05-17', lastDayOfReceiptPeriod)).toBe(true)
    expect(startsMethodValidity('2027-01-02', '2026-05-17', lastDayOfReceiptPeriod)).toBe(false)
    expect(startsMethodValidity('2026-12-31', '2026-05-17', lastDayOfReceiptPeriod)).toBe(false)
    expect(startsMethodValidity('2026-07-01', '2026-05-17', lastDayOfReceiptPeriod)).toBe(false)
  })

  it("is no day before the Assignment's start", () => {
    expect(startsMethodValidity('2026-01-01', '2026-05-17', lastDayOfReceiptPeriod)).toBe(false)
  })

  it('follows the boundary of the Jurisdiction: the first of a month where that is the calendar month', () => {
    const monthly = fictional.chargingReceipt.lastDayOfReceiptPeriod

    expect(startsMethodValidity('2026-07-01', '2026-05-17', monthly)).toBe(true)
    expect(startsMethodValidity('2026-07-02', '2026-05-17', monthly)).toBe(false)
  })
})

describe('a change of the Cost Basis method', () => {
  const pauschale = basis({ method: 'strompreispauschale' })
  const december = { period: { from: '2026-12-01', to: '2026-12-31' }, withdrawn: false }
  const november = { period: { from: '2026-11-01', to: '2026-11-30' }, withdrawn: false }

  it('is free while no Charging Receipt is issued', () => {
    expect(methodChangeBlockedBy(pauschale, basis({ method: 'quantityOnly' }), [])).toBeUndefined()
  })

  it('is blocked within a year for which a Charging Receipt is issued, which it names', () => {
    expect(
      methodChangeBlockedBy(pauschale, basis({ method: 'quantityOnly' }), [november, december]),
    ).toEqual(november.period)
  })

  it('is free from the first day of a later year on', () => {
    const fromNewYear = basis({
      method: 'strompreispauschale',
      changes: [{ validFrom: '2027-01-01', method: 'quantityOnly' }],
    })

    expect(methodChangeBlockedBy(pauschale, fromNewYear, [december])).toBeUndefined()
  })

  it('is blocked where it starts on the first day of a year a Charging Receipt is issued for', () => {
    const fromNewYear = basis({
      method: 'strompreispauschale',
      changes: [{ validFrom: '2027-01-01', method: 'quantityOnly' }],
    })
    const march = { period: { from: '2027-03-01', to: '2027-03-31' }, withdrawn: false }

    expect(methodChangeBlockedBy(pauschale, fromNewYear, [march])).toEqual(march.period)
    // Taking the change back is a change of the method of that year too.
    expect(methodChangeBlockedBy(fromNewYear, pauschale, [march])).toEqual(march.period)
  })

  it('is free for the years before a change that stays, though a later year has a Charging Receipt', () => {
    const before = basis({
      method: 'strompreispauschale',
      changes: [{ validFrom: '2027-01-01', method: 'quantityOnly' }],
    })
    const after = basis({
      method: 'householdSupplierPrice',
      changes: [{ validFrom: '2027-01-01', method: 'quantityOnly' }],
    })
    const march = { period: { from: '2027-03-01', to: '2027-03-31' }, withdrawn: false }

    expect(methodChangeBlockedBy(before, after, [march])).toBeUndefined()
  })

  it('is not blocked by what leaves the method of the year as it is', () => {
    const repriced = basis({
      method: 'strompreispauschale',
      householdPrices: [{ validFrom: '2026-01-01', priceE4: 3000 }],
    })

    expect(methodChangeBlockedBy(pauschale, repriced, [december])).toBeUndefined()
  })

  it('is free again once every Charging Receipt of the year is withdrawn', () => {
    const quantityOnly = basis({ method: 'quantityOnly' })

    expect(
      methodChangeBlockedBy(pauschale, quantityOnly, [
        { ...november, withdrawn: true },
        { ...december, withdrawn: true },
      ]),
    ).toBeUndefined()
    // One that is not withdrawn keeps the block.
    expect(
      methodChangeBlockedBy(pauschale, quantityOnly, [{ ...november, withdrawn: true }, december]),
    ).toEqual(december.period)
  })
})
