import { describe, expect, it } from 'vitest'
import { exportPresets } from './export-spans.ts'

describe('the presets of the Bookkeeping Export', () => {
  it('are the month, the quarter and the year before today', () => {
    expect(exportPresets('2027-05-17')).toEqual({
      previousMonth: { from: '2027-04-01', to: '2027-04-30' },
      previousQuarter: { from: '2027-01-01', to: '2027-03-31' },
      previousYear: { from: '2026-01-01', to: '2026-12-31' },
    })
  })

  it('reach back into the year before at its start', () => {
    expect(exportPresets('2028-01-01')).toEqual({
      previousMonth: { from: '2027-12-01', to: '2027-12-31' },
      previousQuarter: { from: '2027-10-01', to: '2027-12-31' },
      previousYear: { from: '2027-01-01', to: '2027-12-31' },
    })
  })

  it('know the last day of February in a leap year', () => {
    expect(exportPresets('2028-03-31').previousMonth).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    })
  })
})
