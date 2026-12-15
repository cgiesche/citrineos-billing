import { describe, expect, it } from 'vitest'
import { valuationOn } from '../billing/cost-basis.ts'
import { germany } from '../jurisdiction/germany.ts'
import {
  householdPricesIn,
  monthlySubtotals,
  receiptPeriods,
  receiptTotalCents,
  valueLines,
} from './receipt-lines.ts'

const berlin = 'Europe/Berlin'

/** A Transaction on a day at 10:00 UTC, with consistent readings. */
const transaction = (day: string, quantityWh: number) => ({
  transactionId: `${day} ${quantityWh}`,
  startedAt: new Date(`${day}T10:00:00Z`),
  endedAt: new Date(`${day}T11:00:00Z`),
  stationName: 'SIM-16',
  evseId: null,
  evseNumber: null,
  label: 'Testkarte Blau',
  meterStartWh: 1_000_000,
  meterStopWh: 1_000_000 + quantityWh,
  citrineosTotalKwh: quantityWh / 1000,
})

const values = { statutoryCostBases: germany.statutoryCostBases, overrides: [] }

/** Values lines by a Cost Basis, with the Reference Values Germany ships. */
const valuedBy = (
  costBasis: Parameters<typeof valuationOn>[0],
  sources: ReturnType<typeof transaction>[],
) =>
  valueLines(sources, {
    valuationOf: (source) =>
      valuationOn(costBasis, source.startedAt.toISOString().slice(0, 10), values),
  })

describe('the lines of a Charging Receipt', () => {
  it('are valued by the household supplier price: quantity times price, rounded per line, then summed', () => {
    const lines = valuedBy(
      {
        method: 'householdSupplierPrice',
        changes: [],
        householdPrices: [
          { validFrom: '2026-01-01', priceE4: 3333 },
          { validFrom: '2026-12-15', priceE4: 3555 },
        ],
      },
      // 7.250 kWh at 0.3333 is 2.416425, 20 kWh at 0.3555 is 7.11, 0.005 kWh at 0.3555 is 0.0017775.
      [
        transaction('2026-12-20', 20_000),
        transaction('2026-12-11', 7_250),
        transaction('2026-12-21', 5),
      ],
    )

    expect(lines.map((line) => line.valued)).toEqual([
      { quantityWh: 7_250, unitPriceE4: 3333, amountCents: 242, overrideId: null },
      { quantityWh: 20_000, unitPriceE4: 3555, amountCents: 711, overrideId: null },
      { quantityWh: 5, unitPriceE4: 3555, amountCents: 0, overrideId: null },
    ])
    expect(receiptTotalCents(lines)).toBe(953)
  })

  it('rounds half a cent up, per line', () => {
    // 1.5 kWh at 0.3300 is 0.495 each: 0.50 per line, 1.00 in sum, where the sum rounded once would be 0.99.
    const lines = valuedBy(
      {
        method: 'householdSupplierPrice',
        changes: [],
        householdPrices: [{ validFrom: '2026-01-01', priceE4: 3300 }],
      },
      [transaction('2026-12-11', 1_500), transaction('2026-12-12', 1_500)],
    )

    expect(lines.map((line) => line.valued?.amountCents)).toEqual([50, 50])
    expect(receiptTotalCents(lines)).toBe(100)
  })

  it('are valued by the Strompreispauschale of the year of the start day', () => {
    const lines = valuedBy({ method: 'strompreispauschale', changes: [], householdPrices: [] }, [
      transaction('2026-12-11', 7_250),
      transaction('2026-12-20', 20_000),
    ])

    // 0.34 per kWh in 2026: 2.465 and 6.80.
    expect(lines.map((line) => line.valued)).toEqual([
      { quantityWh: 7_250, unitPriceE4: 3400, amountCents: 247, overrideId: null },
      { quantityWh: 20_000, unitPriceE4: 3400, amountCents: 680, overrideId: null },
    ])
    expect(receiptTotalCents(lines)).toBe(927)
  })

  it('name the Override a value came from', () => {
    const [line] = valueLines([transaction('2027-01-15', 10_000)], {
      valuationOf: () => ({ method: 'strompreispauschale', unitPriceE4: 3500, overrideId: 'o-1' }),
    })

    expect(line?.valued).toEqual({
      quantityWh: 10_000,
      unitPriceE4: 3500,
      amountCents: 350,
      overrideId: 'o-1',
    })
  })

  it('have no price, no amount and no money total with quantity only', () => {
    const lines = valuedBy({ method: 'quantityOnly', changes: [], householdPrices: [] }, [
      transaction('2026-12-11', 7_250),
      transaction('2026-12-20', 20_000),
    ])

    expect(lines.map((line) => line.valued)).toEqual([
      { quantityWh: 7_250, unitPriceE4: null, amountCents: null, overrideId: null },
      { quantityWh: 20_000, unitPriceE4: null, amountCents: null, overrideId: null },
    ])
    expect(receiptTotalCents(lines)).toBeNull()
  })

  it('have no value where the Cost Basis has none: nothing is valued at 0, and no other year stands in', () => {
    // Germany ships no Strompreispauschale for 2027.
    const lines = valuedBy({ method: 'strompreispauschale', changes: [], householdPrices: [] }, [
      transaction('2026-12-20', 20_000),
      transaction('2027-01-15', 10_000),
    ])

    expect(lines.map((line) => line.valued?.amountCents)).toEqual([680, undefined])
    // The total is that of the lines that have an amount.
    expect(receiptTotalCents(lines)).toBe(680)
  })

  it('have no value while the readings put the quantity in doubt', () => {
    const [line] = valueLines([{ ...transaction('2026-12-11', 7_250), meterStopWh: null }], {
      valuationOf: () => ({ method: 'quantityOnly', unitPriceE4: null, overrideId: null }),
    })

    expect(line?.valued).toBeUndefined()
  })
})

describe('the Receipt Periods of a span of days', () => {
  const calendarYear = germany.chargingReceipt.lastDayOfReceiptPeriod

  it('are the span itself within a calendar year', () => {
    expect(receiptPeriods({ from: '2026-12-01', to: '2026-12-31' }, calendarYear)).toEqual([
      { from: '2026-12-01', to: '2026-12-31' },
    ])
  })

  it('are two across the turn of a calendar year, cut at the 31 December', () => {
    expect(receiptPeriods({ from: '2026-12-01', to: '2027-01-31' }, calendarYear)).toEqual([
      { from: '2026-12-01', to: '2026-12-31' },
      { from: '2027-01-01', to: '2027-01-31' },
    ])
  })

  it('are one per calendar year over several', () => {
    expect(receiptPeriods({ from: '2025-11-15', to: '2027-02-10' }, calendarYear)).toEqual([
      { from: '2025-11-15', to: '2025-12-31' },
      { from: '2026-01-01', to: '2026-12-31' },
      { from: '2027-01-01', to: '2027-02-10' },
    ])
  })

  it('follow the boundary of the Jurisdiction, whatever it is', () => {
    // A Jurisdiction whose boundary is the end of every month.
    const month = (day: string) =>
      new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0))
        .toISOString()
        .slice(0, 10)
    expect(receiptPeriods({ from: '2027-01-20', to: '2027-03-05' }, month)).toEqual([
      { from: '2027-01-20', to: '2027-01-31' },
      { from: '2027-02-01', to: '2027-02-28' },
      { from: '2027-03-01', to: '2027-03-05' },
    ])
  })
})

describe('the monthly subtotals of a Charging Receipt', () => {
  const line = (startedAt: string, quantityWh: number, amountCents: number | null) => ({
    startedAt: new Date(startedAt),
    quantityWh,
    amountCents,
  })

  it('are none when the Receipt Period lies within one calendar month', () => {
    expect(
      monthlySubtotals(
        { from: '2026-11-01', to: '2026-11-30' },
        [line('2026-11-05T10:00:00Z', 7_250, 247), line('2026-11-20T10:00:00Z', 20_000, 680)],
        berlin,
      ),
    ).toEqual([])
  })

  it('are one per calendar month with lines when the period covers several', () => {
    expect(
      monthlySubtotals(
        { from: '2026-10-01', to: '2026-12-31' },
        [
          line('2026-10-05T10:00:00Z', 7_250, 247),
          line('2026-10-20T10:00:00Z', 20_000, 680),
          line('2026-12-11T10:00:00Z', 10_000, 340),
        ],
        berlin,
      ),
    ).toEqual([
      { month: '2026-10', quantityWh: 27_250, amountCents: 927 },
      { month: '2026-12', quantityWh: 10_000, amountCents: 340 },
    ])
  })

  it('count a Transaction into the month its start day falls in, in the time zone of the instance', () => {
    // 23:30 UTC on 31 October is 00:30 on 1 November in Berlin.
    expect(
      monthlySubtotals(
        { from: '2026-10-15', to: '2026-11-15' },
        [line('2026-10-31T21:00:00Z', 1_000, 34), line('2026-10-31T23:30:00Z', 2_000, 68)],
        berlin,
      ),
    ).toEqual([
      { month: '2026-10', quantityWh: 1_000, amountCents: 34 },
      { month: '2026-11', quantityWh: 2_000, amountCents: 68 },
    ])
  })

  it('are quantities alone with quantity only', () => {
    expect(
      monthlySubtotals(
        { from: '2026-10-01', to: '2026-11-30' },
        [line('2026-10-05T10:00:00Z', 7_250, null), line('2026-11-20T10:00:00Z', 20_000, null)],
        berlin,
      ),
    ).toEqual([
      { month: '2026-10', quantityWh: 7_250, amountCents: null },
      { month: '2026-11', quantityWh: 20_000, amountCents: null },
    ])
  })
})

describe('the household supplier prices of a Receipt Period', () => {
  const prices = [
    { validFrom: '2025-01-01', priceE4: 3000 },
    { validFrom: '2026-07-01', priceE4: 3333 },
    { validFrom: '2026-12-15', priceE4: 3555 },
    { validFrom: '2027-01-01', priceE4: 3700 },
  ]

  it('are the one in force on its first day and every one that begins within it', () => {
    expect(householdPricesIn({ from: '2026-12-01', to: '2026-12-31' }, prices)).toEqual([
      { validFrom: '2026-07-01', priceE4: 3333 },
      { validFrom: '2026-12-15', priceE4: 3555 },
    ])
  })

  it('are the one price that holds throughout', () => {
    expect(householdPricesIn({ from: '2026-08-01', to: '2026-08-31' }, prices)).toEqual([
      { validFrom: '2026-07-01', priceE4: 3333 },
    ])
  })

  it('leave out a period before the first price', () => {
    expect(householdPricesIn({ from: '2024-12-01', to: '2025-01-31' }, prices)).toEqual([
      { validFrom: '2025-01-01', priceE4: 3000 },
    ])
    expect(householdPricesIn({ from: '2024-11-01', to: '2024-11-30' }, prices)).toEqual([])
  })
})
