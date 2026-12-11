import { describe, expect, it } from 'vitest'
import { draftLineOf, linesLeaving } from './draft-lines.ts'

const berlin = 'Europe/Berlin'

/** A Transaction of 7.25 kWh on 2026-12-15, with consistent readings. */
const transaction = {
  authorizationId: 'card',
  startedAt: new Date('2026-12-15T09:00:00Z'),
  endedAt: new Date('2026-12-15T10:00:00Z'),
  meterStartWh: 1_000,
  meterStopWh: 8_250,
  citrineosTotalKwh: 7.25,
}

/** What holds while nothing has happened: the Customer's Assignment covers the day and has a price. */
const facts = {
  dismissed: false,
  assignments: [{ authorizationId: 'card', validFrom: '2026-12-01', validTo: null }],
  exemptions: [],
  priceVersionsOf: () => [{ validFrom: '2026-12-01' }],
  timeZone: berlin,
}

describe('a Transaction on a Draft', () => {
  it('is a line with an amount while nothing has happened to it', () => {
    expect(draftLineOf(transaction, facts)).toEqual({ on: true, blockedBy: null })
  })

  describe('leaves the Draft', () => {
    it('when a User dismisses it', () => {
      expect(draftLineOf(transaction, { ...facts, dismissed: true })).toEqual({ on: false })
    })

    it('when an Exemption covers its start day', () => {
      const exemptions = [{ authorizationId: 'card', validFrom: '2026-12-15', validTo: null }]
      expect(draftLineOf(transaction, { ...facts, exemptions })).toEqual({ on: false })
    })

    it('when no Assignment of the Customer covers its start day any more', () => {
      const ended = [{ authorizationId: 'card', validFrom: '2026-12-01', validTo: '2026-12-14' }]
      expect(draftLineOf(transaction, { ...facts, assignments: ended })).toEqual({ on: false })
      expect(draftLineOf(transaction, { ...facts, assignments: [] })).toEqual({ on: false })
    })

    it('when its quantity drops to zero', () => {
      const zero = { ...transaction, meterStopWh: 1_000, citrineosTotalKwh: 0 }
      expect(draftLineOf(zero, facts)).toEqual({ on: false })
    })

    it('when it is dismissed while it is held: the act of the User counts first', () => {
      const held = { ...transaction, meterStopWh: null }
      expect(draftLineOf(held, { ...facts, dismissed: true })).toEqual({ on: false })
    })
  })

  describe('stays as a blocked line', () => {
    it('when a reading goes missing, with that reason', () => {
      expect(draftLineOf({ ...transaction, meterStopWh: null }, facts)).toEqual({
        on: true,
        blockedBy: { reason: 'held', hold: 'readingMissing' },
      })
    })

    it('when the total CitrineOS reports contradicts the readings', () => {
      expect(draftLineOf({ ...transaction, citrineosTotalKwh: 9 }, facts)).toEqual({
        on: true,
        blockedBy: { reason: 'held', hold: 'totalContradicts' },
      })
    })

    it('when the end reading falls below the start reading', () => {
      expect(draftLineOf({ ...transaction, meterStopWh: 900 }, facts)).toEqual({
        on: true,
        blockedBy: { reason: 'held', hold: 'readingsBackwards' },
      })
    })

    it('when it loses its price: no Price Version for its start day', () => {
      const priceVersionsOf = () => [{ validFrom: '2026-12-16' }]
      expect(draftLineOf(transaction, { ...facts, priceVersionsOf })).toEqual({
        on: true,
        blockedBy: { reason: 'noPrice' },
      })
    })

    it('when it loses its end time, which decides the VAT rate', () => {
      expect(draftLineOf({ ...transaction, endedAt: null }, facts)).toEqual({
        on: true,
        blockedBy: { reason: 'noPrice' },
      })
    })
  })

  it('is a line again once a User releases the held Transaction', () => {
    const released = { ...transaction, citrineosTotalKwh: 9, released: true }
    expect(draftLineOf(released, facts)).toEqual({ on: true, blockedBy: null })
  })
})

describe('a Draft whose lines leave', () => {
  const line = { on: true, blockedBy: null } as const
  const blocked = { on: true, blockedBy: { reason: 'noPrice' } } as const
  const gone = { on: false } as const

  it('keeps its other lines', () => {
    expect(linesLeaving([line, gone, line], (it) => it)).toEqual({
      leaving: [gone],
      draftEmpty: false,
    })
  })

  it('is deleted when it loses its last line', () => {
    expect(linesLeaving([gone, gone], (it) => it)).toEqual({
      leaving: [gone, gone],
      draftEmpty: true,
    })
  })

  it('stays while it holds only blocked lines: it is not empty', () => {
    expect(linesLeaving([blocked, gone], (it) => it)).toEqual({
      leaving: [gone],
      draftEmpty: false,
    })
  })

  it('stays as it is while no line leaves', () => {
    expect(linesLeaving([line, blocked], (it) => it)).toEqual({ leaving: [], draftEmpty: false })
  })
})
