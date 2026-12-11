/**
 * How the numbers of a range are written and counted (spec section 5.3).
 * Nothing here reads the database: the functions say what the next number
 * is, and whether a format could repeat a number that exists.
 */

/** The two ranges: Invoices with Cancellation Invoices, and Charging Receipts. */
export const numberRanges = ['invoice', 'chargingReceipt'] as const
export type NumberRange = (typeof numberRanges)[number]

/** The format of a range: prefix, year and counter, joined by hyphens. */
export type NumberFormat = {
  /** May be empty. */
  prefix: string
  /** Whether the number carries the year of the document date. */
  withYear: boolean
  /** The counter is padded with zeros to this many digits. */
  counterDigits: number
}

/**
 * The last counter handed out per series. A format with the year has one
 * series per year, so its counter restarts; a format without has one series.
 */
export type Counters = Record<number, number>

/** The one series of a format without year. */
const NO_YEAR = 0

const seriesOf = (format: NumberFormat, year: number) => (format.withYear ? year : NO_YEAR)

export function formatNumber(format: NumberFormat, year: number, counter: number): string {
  return [
    ...(format.prefix === '' ? [] : [format.prefix]),
    ...(format.withYear ? [String(year)] : []),
    String(counter).padStart(format.counterDigits, '0'),
  ].join('-')
}

/** The number a document dated in `year` gets next, and the series and counter it uses up. */
export function nextNumber(format: NumberFormat, counters: Counters, year: number) {
  const series = seriesOf(format, year)
  const counter = (counters[series] ?? 0) + 1
  return { number: formatNumber(format, year, counter), series, counter }
}

/** The series a start value set in `year` applies to. */
export const seriesForStartValue = seriesOf

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')

/**
 * The first existing number that a range could hand out again if it went on
 * in `format` with `nextCounter` as the next counter of the series of `year`,
 * the current year. A later year starts at 1; a past year gets no new number,
 * because the year comes from the document date and that is always today.
 */
export function collidingNumber(
  format: NumberFormat,
  from: { year: number; nextCounter: number },
  existing: Iterable<string>,
): string | undefined {
  const shape = new RegExp(
    `^${[
      ...(format.prefix === '' ? [] : [escaped(format.prefix)]),
      ...(format.withYear ? ['(?<year>\\d{4})'] : []),
      '(?<counter>\\d+)',
    ].join('-')}$`,
  )
  for (const number of existing) {
    const parts = shape.exec(number)?.groups
    if (!parts?.counter) continue
    const counter = Number(parts.counter)
    const year = format.withYear ? Number(parts.year) : from.year
    // Only what the format itself would write: `0001`, not `01`, for counter 1 with 4 digits.
    if (counter < 1 || formatNumber(format, year, counter) !== number) continue
    if (year === from.year ? counter >= from.nextCounter : year > from.year) return number
  }
  return undefined
}
