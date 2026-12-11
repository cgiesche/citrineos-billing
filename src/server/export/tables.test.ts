import { describe, expect, it } from 'vitest'
import { csv, issuedWithin, taxTotalRows } from './tables.ts'

describe('which documents fall in the span of a Bookkeeping Export', () => {
  const march = { from: '2027-03-01', to: '2027-03-31' }
  const documents = [
    { number: 'A', issuedOn: '2027-02-28' },
    { number: 'B', issuedOn: '2027-03-01' },
    { number: 'C', issuedOn: '2027-03-17' },
    { number: 'D', issuedOn: '2027-03-31' },
    { number: 'E', issuedOn: '2027-04-01' },
  ]
  const numbers = (span: { from: string; to: string }) =>
    issuedWithin(documents, span).map((document) => document.number)

  it('are those issued from its first day to its last, both included', () => {
    expect(numbers(march)).toEqual(['B', 'C', 'D'])
  })

  it('are those of one day where the span is that day', () => {
    expect(numbers({ from: '2027-03-17', to: '2027-03-17' })).toEqual(['C'])
  })

  it('are none where nothing was issued in it', () => {
    expect(numbers({ from: '2026-01-01', to: '2026-12-31' })).toEqual([])
  })

  it('puts each document in one of two spans that meet, never in both', () => {
    const first = numbers({ from: '2027-01-01', to: '2027-03-17' })
    const second = numbers({ from: '2027-03-18', to: '2027-12-31' })
    expect([...first, ...second]).toEqual(['A', 'B', 'C', 'D', 'E'])
  })
})

describe('the tax totals rows of a document', () => {
  it('are one row for one VAT rate', () => {
    expect(
      taxTotalRows({
        number: 'RE-2027-0001',
        totalNetCents: 10000,
        totalVatCents: 1900,
        totalGrossCents: 11900,
        vatBreakdown: [
          {
            category: 'S',
            rateBasisPoints: 1900,
            netCents: 10000,
            vatCents: 1900,
            grossCents: 11900,
          },
        ],
      }),
    ).toEqual([
      {
        number: 'RE-2027-0001',
        category: 'S',
        rateBasisPoints: 1900,
        netCents: 10000,
        vatCents: 1900,
        grossCents: 11900,
      },
    ])
  })

  it('are one row per rate for two VAT rates', () => {
    const rows = taxTotalRows({
      number: 'RE-2027-0002',
      totalNetCents: 30000,
      totalVatCents: 4000,
      totalGrossCents: 34000,
      vatBreakdown: [
        {
          category: 'S',
          rateBasisPoints: 1000,
          netCents: 10000,
          vatCents: 1000,
          grossCents: 11000,
        },
        {
          category: 'S',
          rateBasisPoints: 1500,
          netCents: 20000,
          vatCents: 3000,
          grossCents: 23000,
        },
      ],
    })
    expect(
      rows.map((row) => [row.number, row.rateBasisPoints, row.netCents, row.vatCents]),
    ).toEqual([
      ['RE-2027-0002', 1000, 10000, 1000],
      ['RE-2027-0002', 1500, 20000, 3000],
    ])
  })

  it('are one row with no VAT for a document without VAT', () => {
    expect(
      taxTotalRows({
        number: 'RE-2027-0003',
        totalNetCents: 4567,
        totalVatCents: 0,
        totalGrossCents: 4567,
        vatBreakdown: [],
      }),
    ).toEqual([
      {
        number: 'RE-2027-0003',
        category: null,
        rateBasisPoints: null,
        netCents: 4567,
        vatCents: 0,
        grossCents: 4567,
      },
    ])
  })

  it('keep the sign of a Cancellation Invoice', () => {
    expect(
      taxTotalRows({
        number: 'RE-2027-0004',
        totalNetCents: -4567,
        totalVatCents: 0,
        totalGrossCents: -4567,
        vatBreakdown: [],
      }),
    ).toMatchObject([{ rateBasisPoints: null, netCents: -4567, grossCents: -4567 }])
  })
})

describe('a table as CSV', () => {
  it('is comma-separated with a header line, and quotes what a comma, a quote or a line break would break', () => {
    expect(
      csv(
        ['number', 'name', 'note'],
        [
          ['RE-1', 'Müller, Anna', 'said "paid"'],
          ['RE-2', 'Zeile\nzwei', ''],
        ],
      ),
    ).toBe('number,name,note\r\nRE-1,"Müller, Anna","said ""paid"""\r\nRE-2,"Zeile\nzwei",\r\n')
  })
})
