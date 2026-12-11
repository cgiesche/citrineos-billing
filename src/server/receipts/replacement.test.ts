import { describe, expect, it } from 'vitest'
import { replacedReceipt, type WithdrawnReceipt } from './replacement.ts'

const december = { from: '2026-12-01', to: '2026-12-31' }

const withdrawn = (receipt: Partial<WithdrawnReceipt>): WithdrawnReceipt => ({
  id: 'first',
  assignmentId: 'assignment',
  period: december,
  withdrawnAt: new Date('2027-01-21T09:00:00Z'),
  replaced: false,
  ...receipt,
})

const draft = { assignmentId: 'assignment', period: december }

describe('a Charging Receipt is a replacement', () => {
  it('when a Charging Receipt for the same Assignment and period was withdrawn: of that one', () => {
    expect(replacedReceipt(draft, [withdrawn({})])?.id).toBe('first')
  })

  it('not when nothing was withdrawn', () => {
    expect(replacedReceipt(draft, [])).toBeUndefined()
  })

  it('not of a withdrawn Charging Receipt of another Assignment', () => {
    expect(replacedReceipt(draft, [withdrawn({ assignmentId: 'other' })])).toBeUndefined()
  })

  it('not of a withdrawn Charging Receipt for another period, even one that overlaps', () => {
    expect(
      replacedReceipt(draft, [
        withdrawn({ period: { from: '2026-11-01', to: '2026-11-30' } }),
        withdrawn({ period: { from: '2026-12-01', to: '2026-12-15' } }),
        withdrawn({ period: { from: '2026-11-01', to: '2026-12-31' } }),
      ]),
    ).toBeUndefined()
  })

  it('not of a withdrawn Charging Receipt that another one has replaced already', () => {
    expect(replacedReceipt(draft, [withdrawn({ replaced: true })])).toBeUndefined()
  })

  it('of the replacement that was withdrawn in turn, not of the one that replacement replaced', () => {
    expect(
      replacedReceipt(draft, [
        withdrawn({ id: 'first', replaced: true }),
        withdrawn({ id: 'second', withdrawnAt: new Date('2027-02-01T09:00:00Z') }),
      ])?.id,
    ).toBe('second')
  })

  it('of the one withdrawn last, where several stand unreplaced', () => {
    expect(
      replacedReceipt(draft, [
        withdrawn({ id: 'later', withdrawnAt: new Date('2027-02-01T09:00:00Z') }),
        withdrawn({ id: 'earlier', withdrawnAt: new Date('2027-01-21T09:00:00Z') }),
      ])?.id,
    ).toBe('later')
  })
})
