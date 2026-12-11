import { eq, isNotNull, ne } from 'drizzle-orm'
import { refuse } from '../api/trpc.ts'
import { type Day, dayOf } from '../billing/rules.ts'
import type { Database } from '../db/client.ts'
import {
  chargingReceipts,
  documentStubs,
  invoices,
  numberCounters,
  numberRanges as rangeRows,
} from '../db/schema.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import {
  type Counters,
  collidingNumber,
  type NumberFormat,
  type NumberRange,
  nextNumber,
  numberRanges,
  seriesForStartValue,
} from './numbering.ts'

/**
 * The two number ranges in the database (spec section 5.3): their formats as
 * the Operator set them, and the counters. A number leaves a range only
 * through `assignNumber`, which Issue calls.
 */

type Clock = { timeZone: string; now: () => Date; jurisdiction: Jurisdiction }

/** A transaction on the database. */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

export type NumberRangeView = NumberFormat & {
  range: NumberRange
  /** The counter of the number the range hands out next, were it today. */
  nextCounter: number
  nextNumber: string
}

export type NumberRangeInput = NumberFormat & {
  range: NumberRange
  /** The start value: the counter of the next number, in the current year where the format has one. */
  nextCounter: number
}

const yearOf = (day: Day) => Number(day.slice(0, 4))

/** The format of a range, locked until the transaction ends so that numbers are handed out one by one. */
async function lockedFormat(tx: Tx, range: NumberRange): Promise<NumberFormat> {
  const [row] = await tx.select().from(rangeRows).where(eq(rangeRows.range, range)).for('update')
  if (!row) throw new Error(`the number range ${range} does not exist`)
  return row
}

async function countersOf(db: Database | Tx, range: NumberRange): Promise<Counters> {
  const rows = await db.select().from(numberCounters).where(eq(numberCounters.range, range))
  return Object.fromEntries(rows.map((row) => [row.series, row.lastCounter]))
}

async function setCounter(tx: Tx, range: NumberRange, series: number, lastCounter: number) {
  await tx
    .insert(numberCounters)
    .values({ range, series, lastCounter })
    .onConflictDoUpdate({
      target: [numberCounters.range, numberCounters.series],
      set: { lastCounter },
    })
}

/**
 * Every number a range has handed out: those of the documents there are, and
 * those of the purged ones, whose stubs keep them for good (spec sections
 * 2.10 and 12.4).
 */
async function existingNumbers(tx: Tx, range: NumberRange): Promise<string[]> {
  const documents = range === 'invoice' ? invoices : chargingReceipts
  const rows = await tx
    .select({ number: documents.number })
    .from(documents)
    .where(isNotNull(documents.number))
  const purged = await tx
    .select({ number: documentStubs.number })
    .from(documentStubs)
    .where(
      range === 'invoice'
        ? ne(documentStubs.kind, 'chargingReceipt')
        : eq(documentStubs.kind, 'chargingReceipt'),
    )
  return [...rows, ...purged].flatMap(({ number }) => (number === null ? [] : [number]))
}

/**
 * Takes the next number of a range for a document dated `issuedOn`. It is
 * called within the transaction of Issue only, so a number is used up exactly
 * when a document gets it.
 */
export async function assignNumber(tx: Tx, range: NumberRange, issuedOn: Day): Promise<string> {
  const format = await lockedFormat(tx, range)
  const next = nextNumber(format, await countersOf(tx, range), yearOf(issuedOn))
  await setCounter(tx, range, next.series, next.counter)
  return next.number
}

export function numberRangeSettings(db: Database, clock: Clock) {
  const thisYear = () => yearOf(dayOf(clock.now(), clock.timeZone))
  return {
    async list(): Promise<NumberRangeView[]> {
      const rows = await db.select().from(rangeRows)
      return Promise.all(
        numberRanges.map(async (range) => {
          const row = rows.find((candidate) => candidate.range === range)
          if (!row) throw new Error(`the number range ${range} does not exist`)
          const next = nextNumber(row, await countersOf(db, range), thisYear())
          return {
            range,
            prefix: row.prefix,
            withYear: row.withYear,
            counterDigits: row.counterDigits,
            nextCounter: next.counter,
            nextNumber: next.number,
          }
        }),
      )
    },

    /**
     * Sets format and start value of a range, for future numbers only. Refuses
     * what could repeat an existing number, a format the other range has (their
     * numbers would be told apart by nothing), and what the Jurisdiction's own
     * check on the format does not accept.
     */
    async save({ range, nextCounter, ...format }: NumberRangeInput): Promise<void> {
      if (!clock.jurisdiction.acceptsNumberFormat(range, format)) refuse('numberFormatNotAllowed')
      await db.transaction(async (tx) => {
        // Always in the same order, so that two saves cannot wait for each other.
        const formats = new Map<NumberRange, NumberFormat>()
        for (const each of numberRanges) formats.set(each, await lockedFormat(tx, each))
        for (const [other, { prefix, withYear }] of formats) {
          if (other !== range && prefix === format.prefix && withYear === format.withYear)
            refuse('numberFormatOfOtherRange')
        }
        const year = thisYear()
        if (collidingNumber(format, { year, nextCounter }, await existingNumbers(tx, range)))
          refuse('numberCouldRepeat')

        await tx.update(rangeRows).set(format).where(eq(rangeRows.range, range))
        await setCounter(tx, range, seriesForStartValue(format, year), nextCounter - 1)
      })
    },
  }
}
