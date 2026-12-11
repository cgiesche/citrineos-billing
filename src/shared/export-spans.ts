/**
 * The spans a Bookkeeping Export offers ready-made (spec section 9): the
 * month, the quarter and the year before today. A day is `YYYY-MM-DD`.
 */

type Span = { from: string; to: string }

const iso = (year: number, month: number, dayOfMonth: number) =>
  new Date(Date.UTC(year, month, dayOfMonth)).toISOString().slice(0, 10)

/** The months `first` to `last` of a year, counted from 0 and allowed to run out of the year. */
const months = (year: number, first: number, last: number): Span => ({
  from: iso(year, first, 1),
  // Day 0 of the month after: the last day of `last`.
  to: iso(year, last + 1, 0),
})

export function exportPresets(today: string): {
  previousMonth: Span
  previousQuarter: Span
  previousYear: Span
} {
  const [year, month] = today.split('-').map(Number) as [number, number]
  const thisMonth = month - 1
  const thisQuarter = thisMonth - (thisMonth % 3)
  return {
    previousMonth: months(year, thisMonth - 1, thisMonth - 1),
    previousQuarter: months(year, thisQuarter - 3, thisQuarter - 1),
    previousYear: months(year - 1, 0, 11),
  }
}
