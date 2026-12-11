import { describe, expect, it } from 'vitest'
import { fictional } from '../../../test/support/fictional-jurisdiction.ts'
import { dayOf } from '../billing/rules.ts'
import { regimeSpanOn, type TaxRegimeSetting } from '../billing/tax.ts'
import { draftPlans, sameDraft } from './draft-split.ts'
import type { PriceKind } from './pricing.ts'

const berlin = 'Europe/Berlin'

type Charged = { id: string; endedAt: Date; priceKind: PriceKind }

/** A Transaction by the time it ended at, priced by a gross Tariff unless said. */
const ended = (id: string, endedAt: string, priceKind: PriceKind = 'gross'): Charged => ({
  id,
  endedAt: new Date(endedAt),
  priceKind,
})

const plansOf = (
  transactions: Charged[],
  requested: { from: string; to: string },
  taxRegimes: TaxRegimeSetting[],
) =>
  draftPlans(transactions, {
    requested,
    regimeSpanOf: (transaction) =>
      regimeSpanOn(fictional, taxRegimes, dayOf(transaction.endedAt, berlin)),
    priceKindOf: (transaction) => transaction.priceKind,
  })

/** The Drafts of the Transactions for a requested period: period, regime, Price Kind and ids. */
const drafts = (...args: Parameters<typeof plansOf>) =>
  plansOf(...args).map(({ period, taxRegime, priceKind, transactions: held }) => [
    `${period.from} to ${period.to}`,
    taxRegime,
    priceKind,
    held.map((transaction) => transaction.id),
  ])

const march = { from: '2027-03-01', to: '2027-03-31' }
const december = { from: '2026-12-01', to: '2026-12-31' }

describe('the Drafts of one Customer for a requested period', () => {
  it('are one Draft with the requested period while there is one Tax Regime and one Price Kind', () => {
    expect(
      drafts([ended('a', '2027-03-02T10:00:00Z'), ended('b', '2027-03-20T10:00:00Z')], march, []),
    ).toEqual([['2027-03-01 to 2027-03-31', 'standard', 'gross', ['a', 'b']]])
  })

  describe('where the Tax Regime switches within the period', () => {
    // Spec section 5.4: switch on 15 March, run for 1 to 31 March.
    const switchOn15March = [{ validFrom: '2027-03-15', taxRegime: 'levyFree' }]

    it('are one Draft per regime, each with the period cut at the switch day', () => {
      expect(
        drafts(
          [
            ended('before', '2027-03-10T10:00:00Z'),
            // Starts on 14 March and ends on 15 March: the end day decides.
            ended('across', '2027-03-14T23:30:00Z'),
            ended('after', '2027-03-20T10:00:00Z'),
          ],
          march,
          switchOn15March,
        ),
      ).toEqual([
        ['2027-03-01 to 2027-03-14', 'standard', 'gross', ['before']],
        ['2027-03-15 to 2027-03-31', 'levyFree', null, ['across', 'after']],
      ])
    })

    it('are a single Draft with the cut period where every Transaction ended under one regime', () => {
      expect(drafts([ended('after', '2027-03-20T10:00:00Z')], march, switchOn15March)).toEqual([
        ['2027-03-15 to 2027-03-31', 'levyFree', null, ['after']],
      ])
    })
  })

  it('give a Transaction that ends under a regime beginning after the period a Draft of its own for the switch day', () => {
    // Spec section 5.4: switch on 1 January, run for December.
    const switchOn1January = [{ validFrom: '2027-01-01', taxRegime: 'levyFree' }]

    expect(
      drafts(
        [
          ended('december', '2026-12-11T10:00:00Z'),
          // 31 December 23:30 to 1 January 01:00, local time.
          ended('new-year', '2027-01-01T00:00:00Z'),
        ],
        december,
        switchOn1January,
      ),
    ).toEqual([
      ['2026-12-01 to 2026-12-31', 'standard', 'gross', ['december']],
      ['2027-01-01 to 2027-01-01', 'levyFree', null, ['new-year']],
    ])
  })

  it('are one Draft per Price Kind under a Tax Regime with VAT, gross first', () => {
    expect(
      drafts(
        [
          ended('net-1', '2027-03-02T10:00:00Z', 'net'),
          ended('gross-1', '2027-03-03T10:00:00Z'),
          ended('net-2', '2027-03-04T10:00:00Z', 'net'),
        ],
        march,
        [],
      ),
    ).toEqual([
      ['2027-03-01 to 2027-03-31', 'standard', 'gross', ['gross-1']],
      ['2027-03-01 to 2027-03-31', 'standard', 'net', ['net-1', 'net-2']],
    ])
  })

  it('are not split by Price Kind under a Tax Regime without VAT', () => {
    expect(
      drafts(
        [ended('net', '2027-03-02T10:00:00Z', 'net'), ended('gross', '2027-03-03T10:00:00Z')],
        march,
        [{ validFrom: '2026-01-01', taxRegime: 'levyFree' }],
      ),
    ).toEqual([['2027-03-01 to 2027-03-31', 'levyFree', null, ['net', 'gross']]])
  })

  it('are up to three where the period also spans a switch to a regime without VAT', () => {
    expect(
      drafts(
        [
          ended('gross-before', '2027-03-02T10:00:00Z'),
          ended('net-before', '2027-03-03T10:00:00Z', 'net'),
          ended('gross-after', '2027-03-16T10:00:00Z'),
          ended('net-after', '2027-03-17T10:00:00Z', 'net'),
        ],
        march,
        [{ validFrom: '2027-03-15', taxRegime: 'levyFree' }],
      ),
    ).toEqual([
      ['2027-03-01 to 2027-03-14', 'standard', 'gross', ['gross-before']],
      ['2027-03-01 to 2027-03-14', 'standard', 'net', ['net-before']],
      ['2027-03-15 to 2027-03-31', 'levyFree', null, ['gross-after', 'net-after']],
    ])
  })
})

describe('a Draft there is already', () => {
  const draft = { customerId: 'anna', requested: march, period: march, priceKind: 'gross' as const }
  const cut = { from: '2027-03-01', to: '2027-03-14' }

  it('is the Draft Transactions belong on when Customer, both periods and Price Kind agree', () => {
    expect(sameDraft(draft, { ...draft })).toBe(true)
  })

  it('is another Draft for another Customer, period or Price Kind', () => {
    expect(sameDraft(draft, { ...draft, customerId: 'bert' })).toBe(false)
    expect(sameDraft(draft, { ...draft, priceKind: 'net' })).toBe(false)
    expect(sameDraft(draft, { ...draft, priceKind: null })).toBe(false)
    // Cut at a Tax Regime switch.
    expect(sameDraft(draft, { ...draft, period: cut })).toBe(false)
    // Requested for another period that was cut to the same days.
    expect(sameDraft({ ...draft, period: cut }, { ...draft, period: cut, requested: cut })).toBe(
      false,
    )
  })
})

describe('the span of a Tax Regime', () => {
  const settings = [
    { validFrom: '2027-03-15', taxRegime: 'levyFree' },
    // The same regime chosen again is no switch.
    { validFrom: '2027-06-01', taxRegime: 'levyFree' },
    { validFrom: '2028-01-01', taxRegime: 'standard' },
  ]
  const span = (day: string, choices = settings) => {
    const { regime, from, to } = regimeSpanOn(fictional, choices, day)
    return { regime: regime.code, from, to }
  }

  it('runs from the beginning to the day before the first switch', () => {
    expect(span('2027-03-14')).toEqual({ regime: 'standard', from: null, to: '2027-03-14' })
  })

  it('runs from a switch day to the day before the next switch', () => {
    const levyFree = { regime: 'levyFree', from: '2027-03-15', to: '2027-12-31' }
    expect(span('2027-03-15')).toEqual(levyFree)
    expect(span('2027-07-01')).toEqual(levyFree)
  })

  it('has no end after the last switch, and neither end without one', () => {
    expect(span('2028-05-01')).toEqual({ regime: 'standard', from: '2028-01-01', to: null })
    expect(span('2027-01-01', [])).toEqual({ regime: 'standard', from: null, to: null })
  })
})
