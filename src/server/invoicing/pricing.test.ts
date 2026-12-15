import { describe, expect, it } from 'vitest'
import { fictional } from '../../../test/support/fictional-jurisdiction.ts'
import { lineTaxOn, type TaxRegimeSetting } from '../billing/tax.ts'
import { invoiceTotals, type LineSource, type PriceVersion, priceLines } from './pricing.ts'

const berlin = 'Europe/Berlin'

// The billing rules run against the fictional Jurisdiction: 10 % until the
// end of 2026 and 12.5 % from 2027, and a Tax Regime without VAT.
const taxOn =
  (taxRegimes: TaxRegimeSetting[] = []) =>
  (endDay: string) =>
    lineTaxOn(endDay, { jurisdiction: fictional, taxRegimes, overrides: [] })

const source = (
  transactionId: string,
  startedAt: string,
  startWh: number,
  stopWh: number,
): LineSource => ({
  transactionId,
  startedAt: new Date(startedAt),
  endedAt: new Date(new Date(startedAt).getTime() + 90 * 60_000),
  stationName: 'SIM-16',
  evseId: null,
  evseNumber: null,
  label: 'Testkarte Blau',
  meterStartWh: startWh,
  meterStopWh: stopWh,
  citrineosTotalKwh: (stopWh - startWh) / 1000,
})

const priceVersions: PriceVersion[] = [
  { id: 'old', validFrom: '2026-01-01', energyPrice: '0.4000', flatFeeCents: 0 },
  { id: 'new', validFrom: '2026-12-11', energyPrice: '0.4567', flatFeeCents: 0 },
]

const price = (sources: LineSource[], versions = priceVersions) =>
  priceLines(sources, { priceVersionsOf: () => versions, timeZone: berlin, taxOn: taxOn() })

describe('the lines of an Invoice', () => {
  it('carry quantity, unit price and amount of their Transaction', () => {
    const [line] = price([source('t1', '2026-12-11T03:13:00Z', 1_500_000, 1_507_250)])

    expect(line?.priced).toEqual({
      quantityWh: 7250,
      unitPriceE4: 4567,
      flatFeeCents: 0,
      priceVersionId: 'new',
      amountCents: 331, // 7.250 kWh at 0.4567 = 3.311075
      taxRegime: 'standard',
      vatCategory: 'S',
      vatRateBasisPoints: 1000,
      vatRateOverrideId: null,
      vatRateMissing: false,
    })
  })

  it('are priced by the Price Version of the start day in the time zone of the instance', () => {
    // 23:30 local time on 10 December: the old price still applies.
    const [before, after] = price([
      source('before', '2026-12-10T22:30:00Z', 0, 10_000),
      source('after', '2026-12-10T23:00:00Z', 0, 10_000),
    ])

    expect(before?.priced).toMatchObject({ priceVersionId: 'old', amountCents: 400 })
    expect(after?.priced).toMatchObject({ priceVersionId: 'new', amountCents: 457 })
  })

  it('are priced whole by the Price Version of the start day, wherever the Transaction ends', () => {
    // Starts at 23:30 local time on 10 December and ends at 01:00 on the 11th, the day of the new price.
    const [line] = price([source('over-midnight', '2026-12-10T22:30:00Z', 0, 10_000)])

    expect(line?.priced).toMatchObject({
      priceVersionId: 'old',
      unitPriceE4: 4000,
      amountCents: 400,
    })
  })

  it('are priced by the Price Versions of the Tariff that applies to their Transaction', () => {
    const night: PriceVersion[] = [
      { id: 'night', validFrom: '2026-01-01', energyPrice: '0.2500', flatFeeCents: 0 },
    ]
    const lines = priceLines(
      [
        source('standard', '2026-12-11T08:00:00Z', 0, 10_000),
        source('night', '2026-12-11T09:00:00Z', 0, 10_000),
      ],
      {
        priceVersionsOf: (line) => (line.transactionId === 'night' ? night : priceVersions),
        timeZone: berlin,
        taxOn: taxOn(),
      },
    )

    expect(lines.map((line) => line.priced?.priceVersionId)).toEqual(['new', 'night'])
    expect(lines.map((line) => line.priced?.amountCents)).toEqual([457, 250])
  })

  it('add the flat fee of the Price Version to quantity times unit price', () => {
    const [line] = price(
      [source('t1', '2026-12-11T03:13:00Z', 1_500_000, 1_507_250)],
      [{ id: 'fee', validFrom: '2026-01-01', energyPrice: '0.4567', flatFeeCents: 150 }],
    )

    // 7.250 kWh at 0.4567 = 3.311075 → 3.31, plus 1.50
    expect(line?.priced).toMatchObject({ unitPriceE4: 4567, flatFeeCents: 150, amountCents: 481 })
  })

  it('are normal lines of 0 for a price of 0', () => {
    const [line] = price(
      [source('free', '2026-12-11T03:13:00Z', 0, 7250)],
      [{ id: 'free', validFrom: '2026-01-01', energyPrice: '0.0000', flatFeeCents: 0 }],
    )

    expect(line?.priced).toMatchObject({
      quantityWh: 7250,
      unitPriceE4: 0,
      flatFeeCents: 0,
      amountCents: 0,
      priceVersionId: 'free',
    })
  })

  it('keep their quantity under a Tariff with only a flat fee', () => {
    const [line] = price(
      [source('fee-only', '2026-12-11T03:13:00Z', 0, 7250)],
      [{ id: 'fee-only', validFrom: '2026-01-01', energyPrice: '0.0000', flatFeeCents: 500 }],
    )

    expect(line?.priced).toMatchObject({
      quantityWh: 7250,
      unitPriceE4: 0,
      flatFeeCents: 500,
      amountCents: 500,
    })
  })

  it('are in the order of their start times', () => {
    const lines = price([
      source('second', '2026-12-12T08:00:00Z', 0, 1000),
      source('first', '2026-12-11T08:00:00Z', 0, 1000),
    ])

    expect(lines.map((line) => line.transactionId)).toEqual(['first', 'second'])
  })

  it('have no amount when the Transaction has no Price Version, no quantity or no end', () => {
    const lines = price([
      source('unpriced', '2025-06-01T08:00:00Z', 0, 1000),
      { ...source('no-reading', '2026-12-11T08:00:00Z', 0, 1000), meterStopWh: null },
      source('zero', '2026-12-11T09:00:00Z', 1000, 1000),
      { ...source('no-end', '2026-12-11T10:00:00Z', 0, 1000), endedAt: null },
    ])

    expect(lines.map((line) => line.priced)).toEqual([undefined, undefined, undefined, undefined])
  })
})

describe('the totals of an Invoice with gross prices', () => {
  it('sum the rounded lines and extract the VAT once from the sum', () => {
    const lines = price([
      // 0.070 kWh at 0.4567 = 0.031969 → 0.03, three times.
      source('a', '2026-12-11T08:00:00Z', 0, 70),
      source('b', '2026-12-12T08:00:00Z', 70, 140),
      source('c', '2026-12-13T08:00:00Z', 140, 210),
    ])

    // 0.09 includes 0.00818… VAT at 10 %. Extracted per line it would be 0.00 three times.
    expect(invoiceTotals(lines)).toEqual({
      grossCents: 9,
      vatCents: 1,
      netCents: 8,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1000, grossCents: 9, vatCents: 1, netCents: 8 },
      ],
    })
  })

  it('carry one VAT block per rate', () => {
    const lines = price([
      source('old-rate', '2026-12-30T08:00:00Z', 0, 24_086), // 11.00
      // Starts in 2026 and ends in 2027: the end day decides the rate.
      source('new-rate', '2026-12-31T22:30:00Z', 0, 24_633), // 11.25
    ])

    expect(invoiceTotals(lines)).toEqual({
      grossCents: 2225,
      vatCents: 225,
      netCents: 2000,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1000, grossCents: 1100, vatCents: 100, netCents: 1000 },
        { category: 'S', rateBasisPoints: 1250, grossCents: 1125, vatCents: 125, netCents: 1000 },
      ],
    })
  })

  it('leave lines without an amount out', () => {
    const lines = price([
      source('priced', '2026-12-11T08:00:00Z', 0, 10_000),
      source('unpriced', '2025-06-01T08:00:00Z', 0, 10_000),
    ])

    expect(invoiceTotals(lines).grossCents).toBe(457)
  })
})

describe('under a Tax Regime without VAT', () => {
  const levyFree = (sources: LineSource[], from = '2026-01-01') =>
    priceLines(sources, {
      priceVersionsOf: () => priceVersions,
      timeZone: berlin,
      taxOn: taxOn([{ validFrom: from, taxRegime: 'levyFree' }]),
    })

  it('a line carries the entered price and no VAT rate', () => {
    const [line] = levyFree([source('t1', '2026-12-11T03:13:00Z', 1_500_000, 1_507_250)])

    expect(line?.priced).toMatchObject({
      amountCents: 331,
      taxRegime: 'levyFree',
      vatCategory: 'O',
      vatRateBasisPoints: null,
    })
  })

  it('the totals are one sum, with no VAT and no VAT block', () => {
    const lines = levyFree([
      source('a', '2026-12-11T08:00:00Z', 0, 10_000),
      source('b', '2026-12-12T08:00:00Z', 10_000, 20_000),
    ])

    expect(invoiceTotals(lines)).toEqual({
      grossCents: 914,
      vatCents: 0,
      netCents: 914,
      vatBreakdown: [],
    })
  })

  it('the end day of a Transaction decides its Tax Regime', () => {
    // The regime begins on 1 January 2027; both Transactions start on 31 December.
    const [before, across] = levyFree(
      [
        source('before', '2026-12-31T08:00:00Z', 0, 10_000),
        // Ends at 01:00 local time on 1 January.
        source('across', '2026-12-31T22:30:00Z', 0, 10_000),
      ],
      '2027-01-01',
    )

    expect(before?.priced).toMatchObject({ taxRegime: 'standard', vatRateBasisPoints: 1000 })
    expect(across?.priced).toMatchObject({ taxRegime: 'levyFree', vatRateBasisPoints: null })
  })
})

describe('the totals of an Invoice with net prices', () => {
  it('sum the rounded lines and add the VAT once to the sum', () => {
    const lines = price([
      // 0.070 kWh at 0.4567 = 0.031969 → 0.03, three times.
      source('a', '2026-12-11T08:00:00Z', 0, 70),
      source('b', '2026-12-12T08:00:00Z', 70, 140),
      source('c', '2026-12-13T08:00:00Z', 140, 210),
    ])

    // 10 % of 0.09 is 0.009 → 0.01. Added per line it would be 0.00 three times.
    expect(invoiceTotals(lines, 'net')).toEqual({
      grossCents: 10,
      vatCents: 1,
      netCents: 9,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1000, grossCents: 10, vatCents: 1, netCents: 9 },
      ],
    })
  })

  it('differ from the totals of the same lines with gross prices', () => {
    const lines = price([source('a', '2026-12-11T08:00:00Z', 0, 24_086)]) // 11.00

    expect(invoiceTotals(lines, 'gross')).toMatchObject({
      grossCents: 1100,
      vatCents: 100,
      netCents: 1000,
    })
    expect(invoiceTotals(lines, 'net')).toMatchObject({
      grossCents: 1210,
      vatCents: 110,
      netCents: 1100,
    })
  })

  it('carry one VAT block per rate', () => {
    const lines = price([
      source('old-rate', '2026-12-30T08:00:00Z', 0, 24_086), // 11.00
      source('new-rate', '2026-12-31T22:30:00Z', 0, 24_633), // 11.25
    ])

    expect(invoiceTotals(lines, 'net')).toEqual({
      grossCents: 2476,
      vatCents: 251,
      netCents: 2225,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1000, grossCents: 1210, vatCents: 110, netCents: 1100 },
        // 12.5 % of 11.25 is 1.40625.
        { category: 'S', rateBasisPoints: 1250, grossCents: 1266, vatCents: 141, netCents: 1125 },
      ],
    })
  })

  it('are one sum under a Tax Regime without VAT: the Price Kind has no effect', () => {
    const lines = priceLines([source('a', '2026-12-11T08:00:00Z', 0, 10_000)], {
      priceVersionsOf: () => priceVersions,
      timeZone: berlin,
      taxOn: taxOn([{ validFrom: '2026-01-01', taxRegime: 'levyFree' }]),
    })

    expect(invoiceTotals(lines, 'net')).toEqual(invoiceTotals(lines, 'gross'))
    expect(invoiceTotals(lines, 'net')).toEqual({
      grossCents: 457,
      vatCents: 0,
      netCents: 457,
      vatBreakdown: [],
    })
  })
})
