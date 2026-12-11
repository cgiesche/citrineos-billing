import { describe, expect, it } from 'vitest'
import { invoiceTotals, type LineSource, priceLines } from './pricing.ts'

const berlin = 'Europe/Berlin'
const standardRate = { category: 'S', rateBasisPointsOn: () => 1900 }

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
  label: 'Testkarte Blau',
  meterStartWh: startWh,
  meterStopWh: stopWh,
  citrineosTotalKwh: (stopWh - startWh) / 1000,
})

const priceVersions = [
  { id: 'old', validFrom: '2026-01-01', energyPrice: '0.4000' },
  { id: 'new', validFrom: '2026-12-11', energyPrice: '0.4567' },
]

const price = (sources: LineSource[]) =>
  priceLines(sources, { priceVersions, timeZone: berlin, vat: standardRate })

describe('the lines of an Invoice', () => {
  it('carry quantity, unit price and amount of their Transaction', () => {
    const [line] = price([source('t1', '2026-12-11T03:13:00Z', 1_500_000, 1_507_250)])

    expect(line?.priced).toEqual({
      quantityWh: 7250,
      unitPriceE4: 4567,
      priceVersionId: 'new',
      amountCents: 331, // 7.250 kWh at 0.4567 = 3.311075
      vatCategory: 'S',
      vatRateBasisPoints: 1900,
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

    // 0.09 includes 0.01437… VAT. Extracted per line it would be 0.00 three times.
    expect(invoiceTotals(lines)).toEqual({
      grossCents: 9,
      vatCents: 1,
      netCents: 8,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1900, grossCents: 9, vatCents: 1, netCents: 8 },
      ],
    })
  })

  it('carry one VAT block per rate', () => {
    const vat = {
      category: 'S',
      rateBasisPointsOn: (day: string) => (day < '2027-01-01' ? 1900 : 2100),
    }
    const lines = priceLines(
      [
        source('old-rate', '2026-12-30T08:00:00Z', 0, 26_057), // 11.90
        // Starts in 2026 and ends in 2027: the end day decides the rate.
        source('new-rate', '2026-12-31T22:30:00Z', 0, 26_495), // 12.10
      ],
      { priceVersions, timeZone: berlin, vat },
    )

    expect(invoiceTotals(lines)).toEqual({
      grossCents: 2400,
      vatCents: 400,
      netCents: 2000,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1900, grossCents: 1190, vatCents: 190, netCents: 1000 },
        { category: 'S', rateBasisPoints: 2100, grossCents: 1210, vatCents: 210, netCents: 1000 },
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
