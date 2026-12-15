import type { Valuation } from '../billing/cost-basis.ts'
import {
  billedQuantityWh,
  type Day,
  dayOf,
  lineAmountCents,
  type MeterReadings,
  type Period,
} from '../billing/rules.ts'

/**
 * The rules of a Charging Receipt that need no database (spec sections 4.3
 * and 5.6): how its lines are valued and summed, where a span of days is cut
 * into Receipt Periods, the subtotals per calendar month and the household
 * supplier prices its Cost Basis block lists.
 */

/** What a line shows of its Transaction, before any value. */
export type ReceiptLineSource = MeterReadings & {
  transactionId: string
  startedAt: Date
  endedAt: Date | null
  stationName: string
  /** The public EVSE ID, where there is one. */
  evseId: string | null
  /** The number of the EVSE, where the Station has several. */
  evseNumber: number | null
  /** The Label of the Authorization. */
  label: string
}

/**
 * Quantity, price and amount of a line: calculated on a Draft, frozen at
 * Issue. The amount is gross; there is no flat fee, and the Tax Regime plays
 * no role. With quantity only there is neither price nor amount.
 */
export type LineValue = {
  quantityWh: number
  /** Per kWh, in ten-thousandths of the currency unit. */
  unitPriceE4: number | null
  amountCents: number | null
  /** The Override the price came from, where it is not a shipped or an entered one. */
  overrideId: string | null
}

/** A line; without `valued` it is a blocked line and keeps its Draft from Issue. */
export type ValuedLine = ReceiptLineSource & { valued: LineValue | undefined }

/**
 * Values the lines of a Charging Receipt by its Cost Basis, in the order of
 * their start times: quantity times price per kWh, rounded commercially to
 * the cent per line. A line has no value while its readings give no quantity
 * or the Cost Basis has no value for its start day.
 */
export function valueLines<S extends ReceiptLineSource>(
  sources: readonly S[],
  rules: {
    /** How the Cost Basis values the Transaction of a line, or nothing where it has no value. */
    valuationOf: (source: S) => Valuation | undefined
  },
): (S & ValuedLine)[] {
  return [...sources]
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    .map((source) => {
      const quantityWh = billedQuantityWh(source)
      const valuation = rules.valuationOf(source)
      if (!quantityWh || !valuation) return { ...source, valued: undefined }
      const { unitPriceE4, overrideId } = valuation
      return {
        ...source,
        valued: {
          quantityWh,
          unitPriceE4,
          amountCents: unitPriceE4 === null ? null : lineAmountCents(quantityWh, unitPriceE4),
          overrideId,
        },
      }
    })
}

/** The money total: the sum of the line amounts, or none where no line has an amount. */
export function receiptTotalCents(lines: readonly ValuedLine[]): number | null {
  const amounts = lines.flatMap(({ valued }) =>
    valued && valued.amountCents !== null ? [valued.amountCents] : [],
  )
  return amounts.length === 0 ? null : amounts.reduce((sum, amount) => sum + amount, 0)
}

function dayAfter(day: Day): Day {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
}

/**
 * The Receipt Periods of a span of days: the span, cut at every boundary the
 * Jurisdiction sets (Germany: the turn of a calendar year), since a Receipt
 * Period never crosses one.
 */
export function receiptPeriods(span: Period, lastDayOfReceiptPeriod: (day: Day) => Day): Period[] {
  const periods: Period[] = []
  for (let from = span.from; from <= span.to; ) {
    const boundary = lastDayOfReceiptPeriod(from)
    // A boundary before the day it is asked for would never end.
    const to = boundary < from || boundary > span.to ? span.to : boundary
    periods.push({ from, to })
    from = dayAfter(to)
  }
  return periods
}

/** What the lines of one calendar month add up to. */
export type MonthlySubtotal = {
  /** `YYYY-MM`. */
  month: string
  quantityWh: number
  /** Absent with quantity only. */
  amountCents: number | null
}

/**
 * The subtotals per calendar month, in the order of the months: printed when
 * the Receipt Period covers several months, and none otherwise. A line counts
 * into the month its start day falls in.
 */
export function monthlySubtotals(
  period: Period,
  lines: readonly { startedAt: Date; quantityWh: number; amountCents: number | null }[],
  timeZone: string,
): MonthlySubtotal[] {
  if (period.from.slice(0, 7) === period.to.slice(0, 7)) return []
  const months = new Map<string, MonthlySubtotal>()
  for (const line of lines) {
    const month = dayOf(line.startedAt, timeZone).slice(0, 7)
    const subtotal = months.get(month) ?? { month, quantityWh: 0, amountCents: null }
    subtotal.quantityWh += line.quantityWh
    if (line.amountCents !== null)
      subtotal.amountCents = (subtotal.amountCents ?? 0) + line.amountCents
    months.set(month, subtotal)
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month))
}

/**
 * The household supplier prices that apply in a Receipt Period, in the order
 * of their days: the one in force on its first day and every one that begins
 * within it.
 */
export function householdPricesIn<P extends { validFrom: Day }>(
  period: Period,
  prices: readonly P[],
): P[] {
  const sorted = [...prices].sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  const atStart = sorted.findLast((price) => price.validFrom <= period.from)
  return sorted.filter(
    (price) => price === atStart || (price.validFrom > period.from && price.validFrom <= period.to),
  )
}
