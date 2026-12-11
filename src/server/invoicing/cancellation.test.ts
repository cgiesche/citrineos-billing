import { describe, expect, it } from 'vitest'
import { negatedLine, negatedTotals } from './cancellation.ts'

describe('what a Cancellation Invoice repeats of the original with negated amounts', () => {
  it('negates the amount and the flat fee of a line and keeps what was measured and its price', () => {
    const line = {
      quantity: '7.250',
      unitPrice: '0.4567',
      meterStartWh: 1_500_000,
      meterStopWh: 1_507_250,
      flatFeeCents: 150,
      amountCents: 481,
    }
    expect(negatedLine(line)).toEqual({ ...line, flatFeeCents: -150, amountCents: -481 })
  })

  it('leaves a flat fee of 0 at 0', () => {
    expect(negatedLine({ flatFeeCents: 0, amountCents: 331 })).toEqual({
      flatFeeCents: 0,
      amountCents: -331,
    })
  })

  it('negates the totals of a gross Invoice, each rate on its own, so that they still add up', () => {
    expect(
      negatedTotals({
        grossCents: 2301,
        vatCents: 267,
        netCents: 2034,
        vatBreakdown: [
          { category: 'S', rateBasisPoints: 700, grossCents: 1070, vatCents: 70, netCents: 1000 },
          { category: 'S', rateBasisPoints: 1900, grossCents: 1231, vatCents: 197, netCents: 1034 },
        ],
      }),
    ).toEqual({
      grossCents: -2301,
      vatCents: -267,
      netCents: -2034,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 700, grossCents: -1070, vatCents: -70, netCents: -1000 },
        {
          category: 'S',
          rateBasisPoints: 1900,
          grossCents: -1231,
          vatCents: -197,
          netCents: -1034,
        },
      ],
    })
  })

  it('negates a total without VAT and leaves a total of 0 at 0', () => {
    expect(
      negatedTotals({ grossCents: 900, vatCents: 0, netCents: 900, vatBreakdown: [] }),
    ).toEqual({ grossCents: -900, vatCents: 0, netCents: -900, vatBreakdown: [] })
    expect(negatedTotals({ grossCents: 0, vatCents: 0, netCents: 0, vatBreakdown: [] })).toEqual({
      grossCents: 0,
      vatCents: 0,
      netCents: 0,
      vatBreakdown: [],
    })
  })
})
