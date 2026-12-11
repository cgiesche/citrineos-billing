import { describe, expect, it } from 'vitest'
import {
  firstDayTheSyncCopies,
  pastHorizon,
  purgeableDocuments,
  purgedNoLater,
  type RetainedDocument,
  retainedUntil,
  retentionEnded,
  shortestRetentionPeriod,
  transactionsGoingWith,
} from './retention.ts'

describe('the Retention Period of a document', () => {
  it('is counted from the end of the calendar year of Issue', () => {
    expect(retainedUntil('2026-01-01', 8)).toBe('2034-12-31')
    expect(retainedUntil('2026-12-31', 8)).toBe('2034-12-31')
    expect(retainedUntil('2027-03-15', 6)).toBe('2033-12-31')
  })

  it('has ended the day after its last day, and not before', () => {
    expect(retentionEnded('2026-06-30', 8, '2034-12-31')).toBe(false)
    expect(retentionEnded('2026-06-30', 8, '2035-01-01')).toBe(true)
  })

  it('never ends while no Retention Period is in force', () => {
    expect(retentionEnded('2026-06-30', undefined, '2099-01-01')).toBe(false)
  })
})

describe('the retention horizon of data on no document', () => {
  it('is reached that many years after the end of the year a Transaction started in', () => {
    expect(pastHorizon('2026-02-01', 3, '2029-12-31')).toBe(false)
    expect(pastHorizon('2026-02-01', 3, '2030-01-01')).toBe(true)
    expect(pastHorizon('2026-12-31', 0, '2027-01-01')).toBe(true)
  })

  it('is where the sync begins: it copies exactly what is not past the horizon', () => {
    const today = '2030-05-05'
    const first = firstDayTheSyncCopies(today, 3)

    expect(first).toBe('2027-01-01')
    expect(pastHorizon('2026-12-31', 3, today)).toBe(true)
    expect(pastHorizon(first, 3, today)).toBe(false)
  })
})

describe('the shortest Retention Period, which the retention horizon must not exceed', () => {
  const series = (key: string, shipped: { validFrom: string; value: number }[]) => ({
    key,
    name: { de: key, en: key },
    unit: 'years' as const,
    dating: 'fromDay' as const,
    source: 'a law',
    shipped,
  })
  const invoices = series('invoice', [{ validFrom: '2025-01-01', value: 8 }])
  const receipts = series('receipt', [{ validFrom: '2025-01-01', value: 6 }])
  const override = (key: string, validFrom: string, value: number) => ({
    id: `${key}-${validFrom}`,
    series: key,
    validFrom,
    value,
  })

  it('is the shortest of those in force today', () => {
    expect(shortestRetentionPeriod([invoices, receipts], [], '2027-03-01')).toBe(6)
  })

  it('follows an Override in force, which wins over the shipped value', () => {
    const overrides = [override('receipt', '2026-01-01', 10)]

    expect(shortestRetentionPeriod([invoices, receipts], overrides, '2027-03-01')).toBe(8)
  })

  it('counts a shorter one that comes into force only later', () => {
    const later = series('receipt', [
      { validFrom: '2025-01-01', value: 6 },
      { validFrom: '2030-01-01', value: 4 },
    ])

    expect(shortestRetentionPeriod([invoices, later], [], '2027-03-01')).toBe(4)
    expect(
      shortestRetentionPeriod(
        [invoices, receipts],
        [override('invoice', '2029-01-01', 2)],
        '2027-03-01',
      ),
    ).toBe(2)
  })

  it('does not count one that is over', () => {
    const shortened = series('receipt', [
      { validFrom: '2020-01-01', value: 2 },
      { validFrom: '2025-01-01', value: 6 },
    ])

    expect(shortestRetentionPeriod([invoices, shortened], [], '2027-03-01')).toBe(6)
  })

  it('is absent while no Retention Period is in force: nothing is ever purged with a document', () => {
    const none = series('receipt', [])

    expect(shortestRetentionPeriod([none], [], '2027-03-01')).toBeUndefined()
  })
})

const document = (
  id: string,
  change: Partial<RetainedDocument> & { holds?: string[]; released?: string[] } = {},
): RetainedDocument => ({
  id,
  cancels: null,
  replaces: null,
  lines: [
    ...(change.holds ?? []).map((transactionId) => ({ transactionId, released: false })),
    ...(change.released ?? []).map((transactionId) => ({ transactionId, released: true })),
  ],
  ...change,
})

describe('the Transactions that go with a Purge', () => {
  it('are those of the purged documents', () => {
    const documents = [document('a', { holds: ['t1', 't2'] }), document('b', { holds: ['t3'] })]

    expect(transactionsGoingWith(['a'], documents)).toEqual(['t1', 't2'])
  })

  it('stay while the Cancellation Invoice of a purged Invoice remains, and go with it', () => {
    const invoice = document('invoice', { released: ['t1'] })
    const cancellation = document('cancellation', { cancels: 'invoice', released: ['t1'] })

    expect(transactionsGoingWith(['invoice'], [invoice, cancellation])).toEqual([])
    expect(transactionsGoingWith(['cancellation'], [cancellation])).toEqual(['t1'])
    expect(transactionsGoingWith(['invoice', 'cancellation'], [invoice, cancellation])).toEqual([
      't1',
    ])
  })

  it('stay while the Invoice that bills them again remains', () => {
    const invoice = document('invoice', { released: ['t1'] })
    const cancellation = document('cancellation', { cancels: 'invoice', released: ['t1'] })
    const again = document('again', { holds: ['t1', 't2'] })
    const all = [invoice, cancellation, again]

    expect(transactionsGoingWith(['invoice', 'cancellation'], all)).toEqual([])
    expect(transactionsGoingWith(['again'], [again])).toEqual(['t1', 't2'])
  })

  it('stay while a Draft has them', () => {
    const invoice = document('invoice', { released: ['t1'] })
    const draft = document('draft', { holds: ['t1'] })

    expect(transactionsGoingWith(['invoice'], [invoice, draft])).toEqual([])
  })
})

describe('what has to be purged before a document, or with it', () => {
  it('is nothing for a document on its own', () => {
    const documents = [document('a', { holds: ['t1'] }), document('b', { holds: ['t2'] })]

    expect(purgedNoLater('a', documents)).toEqual([])
  })

  it('is the Invoice of a Cancellation Invoice, which would no longer be cancelled without it', () => {
    const invoice = document('invoice', { released: ['t1'] })
    const cancellation = document('cancellation', { cancels: 'invoice', released: ['t1'] })

    expect(purgedNoLater('cancellation', [invoice, cancellation])).toEqual(['invoice'])
    expect(purgedNoLater('invoice', [invoice, cancellation])).toEqual([])
    // The Invoice was purged in an earlier Purge.
    expect(purgedNoLater('cancellation', [cancellation])).toEqual([])
  })

  it('is every document that released a Transaction the document holds', () => {
    const invoice = document('invoice', { released: ['t1'] })
    const cancellation = document('cancellation', { cancels: 'invoice', released: ['t1'] })
    const again = document('again', { holds: ['t1'] })

    expect(purgedNoLater('again', [invoice, cancellation, again])).toEqual([
      'invoice',
      'cancellation',
    ])
  })

  it('is the withdrawn Charging Receipt of a replacement', () => {
    const withdrawn = document('withdrawn', { released: ['t1'] })
    const replacement = document('replacement', { replaces: 'withdrawn', holds: ['t2'] })

    expect(purgedNoLater('replacement', [withdrawn, replacement])).toEqual(['withdrawn'])
    expect(purgedNoLater('withdrawn', [withdrawn, replacement])).toEqual([])
  })
})

describe('the documents a Purge may take', () => {
  it('are those whose Retention Period has ended', () => {
    const documents = [document('a', { holds: ['t1'] }), document('b', { holds: ['t2'] })]

    expect(purgeableDocuments(['a'], documents)).toEqual(['a'])
  })

  it('include an Invoice before its Cancellation Invoice of a later year, each by its own year of Issue', () => {
    const invoice = document('invoice', { released: ['t1'] })
    const cancellation = document('cancellation', { cancels: 'invoice', released: ['t1'] })

    expect(purgeableDocuments(['invoice'], [invoice, cancellation])).toEqual(['invoice'])
    expect(purgeableDocuments(['cancellation'], [cancellation])).toEqual(['cancellation'])
  })

  it('leave out a document while one it has to follow is still retained', () => {
    const invoice = document('invoice', { released: ['t1'] })
    const cancellation = document('cancellation', { cancels: 'invoice', released: ['t1'] })
    const again = document('again', { holds: ['t1'] })
    const all = [invoice, cancellation, again]

    expect(purgeableDocuments(['cancellation', 'again'], all)).toEqual([])
    expect(purgeableDocuments(['invoice', 'again'], all)).toEqual(['invoice'])
    expect(purgeableDocuments(['invoice', 'cancellation', 'again'], all)).toEqual([
      'invoice',
      'cancellation',
      'again',
    ])
  })
})
