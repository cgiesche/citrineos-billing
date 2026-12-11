/**
 * The billing rules that need no database: days, quantities, prices, amounts
 * and which Transactions a Draft holds (spec sections 2.8, 2.9, 3.6 and 4).
 *
 * Numbers are whole throughout, so nothing is lost to floating point:
 * quantities in Wh (a kWh with 3 decimals), unit prices in ten-thousandths of
 * the currency unit (4 decimals), amounts in cents.
 */

import type { HoldReason, TransactionCondition } from '../../shared/conditions.ts'

/**
 * The Label of an Authorization, as shown and printed: the Operator's own
 * text where given, otherwise the name CitrineOS holds for it, otherwise the
 * token value (spec section 2.2).
 */
export function labelOf(authorization: {
  operatorLabel: string | null
  citrineosName: string | null
  tokenValue: string
}): string {
  return authorization.operatorLabel ?? authorization.citrineosName ?? authorization.tokenValue
}

/** Whether a text is a calendar day that exists, written `YYYY-MM-DD`. */
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
}

/** A calendar day as `YYYY-MM-DD`; days compare as text. */
export type Day = string

/** A span of whole days, both included. */
export type Period = { from: Day; to: Day }

/** The calendar day an instant falls on in the instance's time zone. */
export function dayOf(instant: Date, timeZone: string): Day {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant)
  const part = (type: string) => parts.find((p) => p.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export type MeterReadings = {
  meterStartWh: number | null
  meterStopWh: number | null
  /** What CitrineOS reports as the total; a cross-check only. */
  citrineosTotalKwh: number | null
  /** A User has released the Transaction with these readings (spec section 2.9). */
  released?: boolean
}

/** How far the reading difference and CitrineOS's total may lie apart, in kWh. */
const TOTAL_TOLERANCE_KWH = 0.01

/**
 * Why the readings put the quantity in doubt, the first that applies: a
 * reading is missing, the end reading is below the start reading, or the
 * reading difference lies more than 0.01 kWh from the total CitrineOS reports.
 * A release does not change the answer: it accepts the doubt, it does not
 * remove it.
 */
export function holdReasonOf(readings: MeterReadings): HoldReason | undefined {
  const { meterStartWh, meterStopWh, citrineosTotalKwh } = readings
  if (meterStartWh === null || meterStopWh === null) return 'readingMissing'
  const quantityWh = meterStopWh - meterStartWh
  if (quantityWh < 0) return 'readingsBackwards'
  if (citrineosTotalKwh !== null) {
    const apart = Math.abs(quantityWh / 1000 - citrineosTotalKwh)
    // The margin keeps a difference of exactly 0.01 from failing on floating-point noise.
    if (apart > TOTAL_TOLERANCE_KWH + 1e-9) return 'totalContradicts'
  }
  return undefined
}

/**
 * Whether a User can release a Transaction held for this reason: only with
 * both readings, and only when their difference can be a quantity at all. An
 * end reading below the start reading gives none, so it leaves dismissing.
 */
export function releasable(reason: HoldReason | undefined): boolean {
  return reason === 'totalContradicts'
}

/**
 * The billed quantity in Wh: the end reading minus the start reading. Not
 * determined (and so on no document) while the readings put it in doubt,
 * unless a User has released the Transaction, which accepts the reading
 * difference as the quantity.
 */
export function billedQuantityWh(readings: MeterReadings): number | undefined {
  const { meterStartWh, meterStopWh } = readings
  const reason = holdReasonOf(readings)
  if (reason !== undefined && !(readings.released && releasable(reason))) return undefined
  if (meterStartWh === null || meterStopWh === null) return undefined
  return meterStopWh - meterStartWh
}

/** A quantity in kWh with 3 decimals and a decimal point, e.g. `7.250`. */
export function formatKwh(quantityWh: number): string {
  return formatScaled(quantityWh, 3)
}

/** Decimals of a unit price. */
export const UNIT_PRICE_DECIMALS = 4

/**
 * A unit price written with a decimal point and up to 4 decimals, in
 * ten-thousandths of the currency unit; nothing when it is not such a number.
 */
export function parseUnitPrice(text: string): number | undefined {
  const match = /^(\d{1,6})(?:\.(\d{1,4}))?$/.exec(text)
  if (!match) return undefined
  return Number(match[1]) * 10 ** UNIT_PRICE_DECIMALS + Number((match[2] ?? '').padEnd(4, '0'))
}

/** A unit price with its 4 decimals and a decimal point, e.g. `0.4500`. */
export function formatUnitPrice(unitPriceE4: number): string {
  return formatScaled(unitPriceE4, UNIT_PRICE_DECIMALS)
}

/**
 * Quantity times unit price plus the flat fee of the Transaction, rounded
 * commercially to the cent. The flat fee is in whole cents.
 */
export function lineAmountCents(quantityWh: number, unitPriceE4: number, flatFeeCents = 0): number {
  // Wh are thousandths of a kWh and the price is in ten-thousandths: the
  // product is in units of 10^-7 of the currency, which is 10^-5 cents.
  return roundedQuotient(BigInt(quantityWh) * BigInt(unitPriceE4), 100_000n) + flatFeeCents
}

/**
 * The VAT a gross sum includes, extracted once from the sum, and the net
 * amount that remains. The rate is in basis points: 1900 is 19 %.
 */
export function extractVat(
  grossCents: number,
  rateBasisPoints: number,
): { vatCents: number; netCents: number } {
  const vatCents = roundedQuotient(
    BigInt(grossCents) * BigInt(rateBasisPoints),
    BigInt(10_000 + rateBasisPoints),
  )
  return { vatCents, netCents: grossCents - vatCents }
}

/**
 * The VAT added to a net sum, once to the sum, and the gross amount that
 * results. The rate is in basis points: 1900 is 19 %.
 */
export function addVat(
  netCents: number,
  rateBasisPoints: number,
): { vatCents: number; grossCents: number } {
  const vatCents = roundedQuotient(BigInt(netCents) * BigInt(rateBasisPoints), 10_000n)
  return { vatCents, grossCents: netCents + vatCents }
}

/** Commercial rounding of a quotient of non-negative whole numbers: half goes up. */
function roundedQuotient(dividend: bigint, divisor: bigint): number {
  return Number((dividend * 2n + divisor) / (divisor * 2n))
}

function formatScaled(value: number, decimals: number): string {
  const digits = String(value).padStart(decimals + 1, '0')
  return `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`
}

/** The Price Version in force on a day: the latest one valid from that day or earlier. */
export function priceVersionFor<V extends { validFrom: Day }>(
  day: Day,
  versions: readonly V[],
): V | undefined {
  let found: V | undefined
  for (const version of versions) {
    if (version.validFrom <= day && (!found || version.validFrom > found.validFrom)) found = version
  }
  return found
}

/** The period of an Assignment or an Exemption: whole days, the last one absent while open-ended. */
export type DayRange = { validFrom: Day; validTo: Day | null }

export type AssignmentPeriod = DayRange & { authorizationId: string }

/** Whether an Assignment or an Exemption covers a day; valid-from and valid-to are both included. */
export function covers(range: DayRange, day: Day): boolean {
  return range.validFrom <= day && (range.validTo === null || day <= range.validTo)
}

/** Whether two periods share a day. An open-ended one reaches every later day. */
export function overlaps(a: DayRange, b: DayRange): boolean {
  return (
    (b.validTo === null || a.validFrom <= b.validTo) &&
    (a.validTo === null || b.validFrom <= a.validTo)
  )
}

/**
 * The entry that keeps a period from being saved: the earliest of the
 * Assignments and Exemptions of the same Authorization that it overlaps, or
 * none (spec section 2.3). An entry being edited is not among `entries`.
 */
export function conflictingEntry<E extends DayRange>(
  period: DayRange,
  entries: readonly E[],
): E | undefined {
  let found: E | undefined
  for (const entry of entries) {
    if (overlaps(period, entry) && (!found || entry.validFrom < found.validFrom)) found = entry
  }
  return found
}

/** The Assignment that covers an Authorization on a day, out of the given ones. */
export function assignmentCovering<A extends AssignmentPeriod>(
  assignments: readonly A[],
  authorizationId: string | null,
  day: Day,
): A | undefined {
  return assignments.find((a) => a.authorizationId === authorizationId && covers(a, day))
}

/**
 * The one condition a Transaction is in (spec section 2.9). An issued Invoice
 * freezes it: no other condition applies while it is on one. Otherwise a
 * Draft that holds it says so; a dismissal counts before anything the copy
 * itself shows; and a Transaction reaches a price only with a quantity above
 * zero and an Assignment that covers its start day. Under a receipt-only
 * Assignment it is an Unreceipted Transaction where an invoiced one makes it
 * an Uninvoiced Transaction.
 *
 * Under an Assignment of an Archived Customer it is a Transaction of an
 * Archived Customer instead, whatever else it would be without a valid
 * document: nothing is settled or created for such a Customer (spec section
 * 12.1). Only what needs no action stays what it is: a Transaction on a
 * document, a dismissed one and one of zero quantity.
 */
export function conditionOf<A extends AssignmentPeriod>(
  transaction: MeterReadings & {
    authorizationId: string | null
    startedAt: Date
    endedAt: Date | null
  },
  facts: {
    /** The Invoice the Transaction is on: a Draft, an issued one, or none. */
    document: 'draft' | 'issued' | null
    dismissed: boolean
    /** Assignments and Exemptions, at least those of the Transaction's Authorization. */
    assignments: readonly A[]
    exemptions: readonly AssignmentPeriod[]
    /** The Price Versions of the Tariff that applies to an Assignment. */
    priceVersionsOf: (assignment: A) => readonly { validFrom: Day }[]
    /**
     * For a receipt-only Assignment, whether its Cost Basis has a value for a
     * Transaction that started on the day; nothing for an invoiced Assignment.
     */
    valuedByCostBasis?: (assignment: A, startDay: Day) => boolean | undefined
    /** Whether the Customer of an Assignment is an Archived Customer. */
    archivedCustomer?: (assignment: A) => boolean
    timeZone: string
  },
): TransactionCondition {
  if (facts.document === 'issued') return 'onIssuedDocument'
  if (facts.document === 'draft') return 'onDraft'
  if (facts.dismissed) return 'dismissed'
  const quantityWh = billedQuantityWh(transaction)
  const startDay = dayOf(transaction.startedAt, facts.timeZone)
  const assignment = assignmentCovering(facts.assignments, transaction.authorizationId, startDay)
  if (quantityWh !== 0 && assignment && facts.archivedCustomer?.(assignment))
    return 'ofArchivedCustomer'
  if (quantityWh === undefined) return 'held'
  if (quantityWh === 0) return 'zeroQuantity'
  if (assignmentCovering(facts.exemptions, transaction.authorizationId, startDay)) return 'exempt'
  if (!assignment) return 'unassigned'
  // A receipt-only Assignment has no Tariff and no VAT: its Cost Basis decides.
  const valued = facts.valuedByCostBasis?.(assignment, startDay)
  if (valued !== undefined) return valued ? 'unreceipted' : 'notPriceable'
  // The end day decides the VAT rate: without an end there is no price.
  if (transaction.endedAt === null) return 'notPriceable'
  if (!priceVersionFor(startDay, facts.priceVersionsOf(assignment))) return 'notPriceable'
  return 'uninvoiced'
}

/** A Transaction of an Assignment that is on an Invoice: its start day, and whether the Invoice is issued. */
export type InvoicedDay = { day: Day; state: 'draft' | 'issued' }

/**
 * Why an Assignment cannot be deleted, or cannot get a new period, given its
 * Transactions that are on Invoices (spec section 2.3). It can be deleted
 * only while none is on an issued Invoice; afterwards its period must keep
 * covering every such Transaction, so it ends no earlier than the day of the
 * last one. A Transaction on a Draft holds nothing: it leaves the Draft
 * (spec section 5.1).
 */
export function assignmentChangeRefusal(
  change: DayRange | 'delete',
  invoiced: readonly InvoicedDay[],
): 'assignmentOnIssuedInvoice' | 'assignmentLeavesIssuedTransaction' | undefined {
  const left = invoiced.filter(
    ({ day, state }) => state === 'issued' && (change === 'delete' || !covers(change, day)),
  )
  if (left.length === 0) return undefined
  return change === 'delete' ? 'assignmentOnIssuedInvoice' : 'assignmentLeavesIssuedTransaction'
}

/**
 * The Transactions a new Draft holds, out of those on no Draft and no issued
 * Invoice: the ones an Assignment of the Customer covers on their start day,
 * whose start day lies in the Billing Period, that have a Price Version for
 * that day in the Tariff of that Assignment, a quantity above zero and
 * consistent readings. An exempt Transaction, one an Exemption covers on its
 * start day, is never among them. The others are left out without comment.
 */
export function transactionsForDraft<
  T extends MeterReadings & {
    authorizationId: string | null
    startedAt: Date
    endedAt: Date | null
  },
  A extends AssignmentPeriod,
>(input: {
  transactions: readonly T[]
  /** The Customer's Assignments. */
  assignments: readonly A[]
  /** The Exemptions of the Authorizations concerned. */
  exemptions: readonly AssignmentPeriod[]
  /** The Price Versions of the Tariff that applies to an Assignment. */
  priceVersionsOf: (assignment: A) => readonly { validFrom: Day }[]
  period: Period
  timeZone: string
}): T[] {
  const { assignments, exemptions, priceVersionsOf, period, timeZone } = input
  return input.transactions
    .filter((transaction) => {
      const startDay = dayOf(transaction.startedAt, timeZone)
      if (startDay < period.from || startDay > period.to) return false
      const assignment = assignmentCovering(assignments, transaction.authorizationId, startDay)
      if (!assignment) return false
      if (assignmentCovering(exemptions, transaction.authorizationId, startDay)) return false
      // Not priceable: nothing is priced at 0 by omission.
      if (!priceVersionFor(startDay, priceVersionsOf(assignment))) return false
      // The end day decides the VAT rate: without an end there is no line.
      if (transaction.endedAt === null) return false
      return (billedQuantityWh(transaction) ?? 0) > 0
    })
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
}
