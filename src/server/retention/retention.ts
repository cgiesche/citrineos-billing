import { type Override, referenceValueOn } from '../billing/reference-values.ts'
import type { Day } from '../billing/rules.ts'
import type { ReferenceValueSeries } from '../jurisdiction/jurisdiction.ts'

/**
 * When retention ends (spec sections 12.2 to 12.4, ADR 0010): a document
 * with the end of its Retention Period, data on no document with the
 * retention horizon. Nothing here deletes anything: it says what a Purge may
 * take, and what goes with it. Needs no database.
 */

const yearOf = (day: Day) => Number(day.slice(0, 4))

/** The last day of the Retention Period of a document: it is counted from the end of the calendar year of Issue. */
export function retainedUntil(issuedOn: Day, years: number): Day {
  return `${yearOf(issuedOn) + years}-12-31`
}

/** Whether the Retention Period of a document has ended. Without a Retention Period in force it never does. */
export function retentionEnded(issuedOn: Day, years: number | undefined, today: Day): boolean {
  return years !== undefined && today > retainedUntil(issuedOn, years)
}

/**
 * Whether a day is past the retention horizon: that many years after the end
 * of its year. Decides when a Transaction on no document, by its start day,
 * and an ended Assignment or Exemption, by its last day, may be purged.
 */
export function pastHorizon(day: Day, horizonYears: number, today: Day): boolean {
  return today > retainedUntil(day, horizonYears)
}

/**
 * The first start day the sync still copies: a Transaction that started
 * before it is past the horizon and is ignored, so that a purged Transaction
 * is not copied back (spec section 3.3).
 */
export function firstDayTheSyncCopies(today: Day, horizonYears: number): Day {
  return `${yearOf(today) - horizonYears}-01-01`
}

/**
 * The shortest Retention Period in force on a day or coming into force after
 * it, in years; absent where there is none. The retention horizon must not
 * exceed it: the Transactions of a purged document are older than its
 * Retention Period, so a sync that ignores everything before the horizon
 * copies none of them back as long as the horizon is no longer than that
 * (spec section 3.3). Nothing is kept of a purged Transaction to tell it by.
 */
export function shortestRetentionPeriod(
  retentionPeriods: readonly ReferenceValueSeries[],
  overrides: readonly Override[],
  today: Day,
): number | undefined {
  const years = retentionPeriods.flatMap((series) => {
    const later = [
      ...series.shipped,
      ...overrides.filter((override) => override.series === series.key),
    ]
      .map((value) => value.validFrom)
      .filter((validFrom) => validFrom > today)
    return [today, ...later].flatMap((day) => {
      const value = referenceValueOn(series, overrides, day)?.value
      return value === undefined ? [] : [value]
    })
  })
  return years.length === 0 ? undefined : Math.min(...years)
}

/**
 * A document as retention sees it, a Draft included: what it names, and the
 * Transactions of its lines. A released line no longer holds its Transaction
 * but still names it.
 */
export type RetainedDocument = {
  id: string
  /** On a Cancellation Invoice: the Invoice it cancels. */
  cancels: string | null
  /** On a replacement: the withdrawn Charging Receipt it replaces. */
  replaces: string | null
  lines: readonly { transactionId: string; released: boolean }[]
}

/**
 * The Transactions a Purge of these documents removes: those of their lines
 * that no line of a remaining document names. A Transaction on several
 * documents (an Invoice, its Cancellation Invoice, the Invoice that bills it
 * again) goes with the last of them.
 */
export function transactionsGoingWith(
  purged: readonly string[],
  documents: readonly RetainedDocument[],
): string[] {
  const going = new Set(purged)
  const kept = new Set(
    documents
      .filter((document) => !going.has(document.id))
      .flatMap((document) => document.lines.map((line) => line.transactionId)),
  )
  return [
    ...new Set(
      documents
        .filter((document) => going.has(document.id))
        .flatMap((document) => document.lines.map((line) => line.transactionId))
        .filter((transactionId) => !kept.has(transactionId)),
    ),
  ]
}

/**
 * The remaining documents that have to be purged before a document or with
 * it, because they would read wrongly without it: the Invoice of a
 * Cancellation Invoice would no longer be cancelled, a withdrawn Charging
 * Receipt no longer replaced, and a Transaction the document holds would be
 * free again for as long as a document that released it remains.
 */
export function purgedNoLater(id: string, documents: readonly RetainedDocument[]): string[] {
  const document = documents.find((each) => each.id === id)
  if (!document) return []
  const held = new Set(
    document.lines.filter((line) => !line.released).map((line) => line.transactionId),
  )
  return documents
    .filter(
      (other) =>
        other.id !== id &&
        (other.id === document.cancels ||
          other.id === document.replaces ||
          other.lines.some((line) => line.released && held.has(line.transactionId))),
    )
    .map((other) => other.id)
}

/**
 * The documents a Purge may take now, of those whose Retention Period has
 * ended: each one that everything it has to follow has ended too, so that it
 * can go with it.
 */
export function purgeableDocuments(
  ended: readonly string[],
  documents: readonly RetainedDocument[],
): string[] {
  let purgeable = new Set(ended)
  for (;;) {
    const next = new Set(
      [...purgeable].filter((id) =>
        purgedNoLater(id, documents).every((other) => purgeable.has(other)),
      ),
    )
    if (next.size === purgeable.size) return ended.filter((id) => next.has(id))
    purgeable = next
  }
}
