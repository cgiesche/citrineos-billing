import { and, asc, eq, inArray, isNull, not } from 'drizzle-orm'
import type { BillingMode } from '../../shared/billing-mode.ts'
import { refuse } from '../api/trpc.ts'
import type { SessionUser } from '../auth/sessions.ts'
import { dayOf } from '../billing/rules.ts'
import type { Db } from '../db/client.ts'
import {
  assignments,
  authorizations,
  chargingReceiptLines,
  chargingReceipts,
  customers,
  discrepancies,
  exemptions,
  householdPrices,
  invoiceLines,
  invoices,
  transactions,
  users,
} from '../db/schema.ts'
import {
  belongingDifference,
  belongingOn,
  type CopiedFields,
  copiedFieldDifferences,
  type DiscrepancyCause,
  type DiscrepancyValue,
  type Found,
  householdPriceDifference,
  settle,
} from './rules.ts'

/**
 * The Discrepancies as the database records them (spec section 5.9). Nothing
 * here touches a document: a Discrepancy is a row of its own beside the line
 * it is about.
 */

/** An issued document: an Invoice or a Charging Receipt. */
export type DocumentRef = { invoiceId: string } | { chargingReceiptId: string }

/** A line of an issued document: `i:` and the id of an Invoice line, or `r:` and that of a Charging Receipt line. */
const invoiceLineKey = (id: string) => `i:${id}`
const receiptLineKey = (id: string) => `r:${id}`
const lineKeyOf = (row: { invoiceLineId: string | null; chargingReceiptLineId: string | null }) =>
  row.invoiceLineId
    ? invoiceLineKey(row.invoiceLineId)
    : receiptLineKey(row.chargingReceiptLineId ?? '')
const lineColumnsOf = (line: string) =>
  line.startsWith('i:')
    ? { invoiceLineId: line.slice(2), chargingReceiptLineId: null }
    : { invoiceLineId: null, chargingReceiptLineId: line.slice(2) }

const copyColumns = {
  transactionId: transactions.id,
  citrineosId: transactions.citrineosId,
  citrineosTransactionId: transactions.citrineosTransactionId,
  citrineosStationId: transactions.citrineosStationId,
  authorizationId: transactions.authorizationId,
  authorization: authorizations.tokenValue,
  rawToken: transactions.rawToken,
  startedAt: transactions.startedAt,
  endedAt: transactions.endedAt,
  meterStartWh: transactions.meterStartWh,
  meterStopWh: transactions.meterStopWh,
  citrineosTotalKwh: transactions.citrineosTotalKwh,
  stopReason: transactions.stopReason,
  stationName: transactions.stationName,
  meterSerialNumber: transactions.meterSerialNumber,
  locationName: transactions.locationName,
  locationStreet: transactions.locationStreet,
  locationPostalCode: transactions.locationPostalCode,
  locationCity: transactions.locationCity,
  locationCountry: transactions.locationCountry,
}

/**
 * The lines that can have a Discrepancy: those of the issued Invoices that
 * are not cancelled and of the issued Charging Receipts that are not
 * withdrawn, each with the copy of its Transaction. A cancellation or a
 * Withdrawal released the lines, and the lines of a Cancellation Invoice
 * never hold.
 */
async function issuedLines(db: Db) {
  const invoiced = await db
    .select({ lineId: invoiceLines.id, customerId: invoices.customerId, ...copyColumns })
    .from(invoiceLines)
    .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
    .innerJoin(transactions, eq(transactions.id, invoiceLines.transactionId))
    .leftJoin(authorizations, eq(authorizations.id, transactions.authorizationId))
    .where(and(eq(invoices.state, 'issued'), not(invoiceLines.released)))
  const receipted = await db
    .select({
      lineId: chargingReceiptLines.id,
      assignmentId: chargingReceipts.assignmentId,
      customerId: assignments.customerId,
      costBasis: chargingReceipts.costBasis,
      ...copyColumns,
    })
    .from(chargingReceiptLines)
    .innerJoin(chargingReceipts, eq(chargingReceipts.id, chargingReceiptLines.chargingReceiptId))
    .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
    .innerJoin(transactions, eq(transactions.id, chargingReceiptLines.transactionId))
    .leftJoin(authorizations, eq(authorizations.id, transactions.authorizationId))
    .where(and(eq(chargingReceipts.state, 'issued'), not(chargingReceiptLines.released)))
  return {
    invoiced: invoiced.map((line) => ({ ...line, line: invoiceLineKey(line.lineId) })),
    receipted: receipted.map((line) => ({ ...line, line: receiptLineKey(line.lineId) })),
  }
}

/**
 * Brings the Discrepancies of the given causes on the given lines in step
 * with the differences found there: raises, follows and ends them. Lines that
 * were not looked at keep theirs.
 */
async function record(
  db: Db,
  causes: readonly DiscrepancyCause[],
  lines: readonly string[],
  found: readonly Found[],
  now: Date,
): Promise<void> {
  const looked = new Set(lines)
  const recorded = (
    await db
      .select()
      .from(discrepancies)
      .where(and(isNull(discrepancies.endedAt), inArray(discrepancies.cause, [...causes])))
  )
    .map((row) => ({
      id: row.id,
      line: lineKeyOf(row),
      cause: row.cause,
      field: row.field,
      newValue: row.newValue,
      acknowledged: row.acknowledgedAt !== null,
    }))
    .filter((row) => looked.has(row.line))
  const { raise, revise, end } = settle(recorded, found)
  if (end.length > 0) {
    await db.update(discrepancies).set({ endedAt: now }).where(inArray(discrepancies.id, end))
  }
  for (const { id, newValue } of revise) {
    await db.update(discrepancies).set({ newValue }).where(eq(discrepancies.id, id))
  }
  if (raise.length > 0) {
    await db.insert(discrepancies).values(
      raise.map(({ line, cause, field, oldValue, newValue }) => ({
        ...lineColumnsOf(line),
        cause,
        field,
        oldValue,
        newValue,
        raisedAt: now,
      })),
    )
  }
}

/**
 * Cause 1 (spec section 3.4): compares each Transaction CitrineOS still
 * holds with its copy where the Transaction is on an issued document, across
 * every copied field. The copy and the document stay as they are; a
 * difference is recorded, and one that is gone ends. A Transaction that is
 * gone from CitrineOS is not looked at: its copy stays, with no warning.
 */
export async function reviewSyncedTransactions(
  db: Db,
  /** What CitrineOS holds now, by the id it gives the Transaction. */
  current: ReadonlyMap<number, CopiedFields>,
  now: Date,
): Promise<void> {
  const { invoiced, receipted } = await issuedLines(db)
  const lines: string[] = []
  const found: Found[] = []
  for (const copy of [...invoiced, ...receipted]) {
    const held = current.get(copy.citrineosId)
    if (!held) continue
    lines.push(copy.line)
    const copied: CopiedFields = {
      ...copy,
      startedAt: copy.startedAt.toISOString(),
      endedAt: copy.endedAt?.toISOString() ?? null,
    }
    for (const difference of copiedFieldDifferences(copied, held)) {
      found.push({ line: copy.line, cause: 'sync', ...difference })
    }
  }
  await record(db, ['sync'], lines, found, now)
}

/**
 * Causes 2 and 3: looks at every line of an issued document for whether its
 * Transaction still belongs to the document's Customer, Assignment and
 * Billing Mode, and, on a Charging Receipt, whether the household supplier
 * price of its start day is still the one the document froze. It runs after
 * every change to an Assignment, an Exemption or a household price, and
 * after every sync. Tariffs, Price Versions, Customer master data, Labels and
 * Overrides are not looked at: they raise nothing.
 */
export async function reviewDiscrepancies(
  db: Db,
  { timeZone, now }: { timeZone: string; now: Date },
): Promise<void> {
  const { invoiced, receipted } = await issuedLines(db)
  const assigned = await db.select().from(assignments)
  const exempt = await db.select().from(exemptions)
  const prices = Map.groupBy(
    (await db.select().from(householdPrices)).map(({ assignmentId, validFrom, price }) => ({
      assignmentId,
      validFrom,
      priceE4: price,
    })),
    (price) => price.assignmentId,
  )
  const found: Found[] = []
  const belonging = (copy: { authorizationId: string | null; startedAt: Date }) =>
    belongingOn(assigned, exempt, copy.authorizationId, dayOf(copy.startedAt, timeZone))

  for (const line of invoiced) {
    const difference = belongingDifference(
      { kind: 'invoice', customerId: line.customerId },
      belonging(line),
    )
    if (difference) found.push({ line: line.line, cause: 'assignment', ...difference })
  }
  for (const line of receipted) {
    const difference = belongingDifference(
      { kind: 'chargingReceipt', customerId: line.customerId, assignmentId: line.assignmentId },
      belonging(line),
    )
    if (difference) found.push({ line: line.line, cause: 'assignment', ...difference })
    const price =
      line.costBasis &&
      householdPriceDifference(
        line.costBasis,
        prices.get(line.assignmentId) ?? [],
        dayOf(line.startedAt, timeZone),
      )
    if (price) found.push({ line: line.line, cause: 'householdPrice', ...price })
  }
  await record(
    db,
    ['assignment', 'householdPrice'],
    [...invoiced, ...receipted].map((line) => line.line),
    found,
    now,
  )
}

const onDocument = (document: DocumentRef) =>
  'invoiceId' in document
    ? eq(invoiceLines.invoiceId, document.invoiceId)
    : eq(chargingReceiptLines.chargingReceiptId, document.chargingReceiptId)

/** The Discrepancies of a document end with it: it was cancelled or withdrawn. */
export async function endDiscrepanciesOf(db: Db, document: DocumentRef, now: Date): Promise<void> {
  const lineIds =
    'invoiceId' in document
      ? db.select({ id: invoiceLines.id }).from(invoiceLines).where(onDocument(document))
      : db
          .select({ id: chargingReceiptLines.id })
          .from(chargingReceiptLines)
          .where(onDocument(document))
  await db
    .update(discrepancies)
    .set({ endedAt: now })
    .where(
      and(
        isNull(discrepancies.endedAt),
        inArray(
          'invoiceId' in document
            ? discrepancies.invoiceLineId
            : discrepancies.chargingReceiptLineId,
          lineIds,
        ),
      ),
    )
}

/** A value as the detail page shows it: where a Transaction belongs names the Customer. */
export type DiscrepancyValueView =
  | string
  | number
  | null
  | { kind: 'unassigned' }
  | { kind: 'exempt' }
  | {
      kind: 'assigned'
      customerId: string
      /** As the Customer is named now. */
      customerName: string
      customerNumber: number | null
      billingMode: BillingMode
    }

export type DiscrepancyView = {
  id: string
  cause: DiscrepancyCause
  field: string
  /** The line it is about: its position on the document and its Transaction. */
  position: number | null
  transactionId: string
  oldValue: DiscrepancyValueView
  newValue: DiscrepancyValueView
  raisedAt: string
  /** Who said "checked, the document stands", and when; absent while it is open. */
  acknowledgement: { by: string; at: string; note: string } | null
}

/**
 * The Discrepancies of a document that have not ended, as its detail page
 * lists them: the open ones and the acknowledged ones, by line.
 */
export async function discrepanciesOf(db: Db, document: DocumentRef): Promise<DiscrepancyView[]> {
  const line = 'invoiceId' in document ? invoiceLines : chargingReceiptLines
  const rows = await db
    .select({
      discrepancy: discrepancies,
      position: line.position,
      transactionId: line.transactionId,
      acknowledgedBy: users.displayName,
    })
    .from(discrepancies)
    .innerJoin(
      line,
      eq(
        line.id,
        'invoiceId' in document ? discrepancies.invoiceLineId : discrepancies.chargingReceiptLineId,
      ),
    )
    .leftJoin(users, eq(users.id, discrepancies.acknowledgedBy))
    .where(and(isNull(discrepancies.endedAt), onDocument(document)))
    .orderBy(asc(line.position), asc(discrepancies.raisedAt), asc(discrepancies.field))
  const named = (value: DiscrepancyValue) =>
    value !== null && typeof value === 'object' && value.kind === 'assigned' ? [value] : []
  const customerIds = [
    ...new Set(
      rows.flatMap(({ discrepancy }) =>
        [...named(discrepancy.oldValue), ...named(discrepancy.newValue)].map(
          (value) => value.customerId,
        ),
      ),
    ),
  ]
  const customerOf = new Map(
    customerIds.length === 0
      ? []
      : (
          await db
            .select({
              id: customers.id,
              name: customers.name,
              customerNumber: customers.customerNumber,
            })
            .from(customers)
            .where(inArray(customers.id, customerIds))
        ).map((customer) => [customer.id, customer]),
  )
  const view = (value: DiscrepancyValue): DiscrepancyValueView => {
    if (value === null || typeof value !== 'object' || value.kind !== 'assigned') return value
    const customer = customerOf.get(value.customerId)
    return {
      kind: 'assigned',
      customerId: value.customerId,
      customerName: customer?.name ?? '',
      customerNumber: customer?.customerNumber ?? null,
      billingMode: value.billingMode,
    }
  }
  return rows.map(({ discrepancy, position, transactionId, acknowledgedBy }) => ({
    id: discrepancy.id,
    cause: discrepancy.cause,
    field: discrepancy.field,
    position,
    transactionId,
    oldValue: view(discrepancy.oldValue),
    newValue: view(discrepancy.newValue),
    raisedAt: discrepancy.raisedAt.toISOString(),
    acknowledgement: discrepancy.acknowledgedAt && {
      by: acknowledgedBy ?? '',
      at: discrepancy.acknowledgedAt.toISOString(),
      note: discrepancy.acknowledgementNote,
    },
  }))
}

/**
 * How many Discrepancies of each document are open: neither ended nor
 * acknowledged. It is what the badge counts wherever the document is listed.
 */
export async function openDiscrepancyCounts(
  db: Db,
): Promise<{ invoices: Map<string, number>; chargingReceipts: Map<string, number> }> {
  const rows = await db
    .select({
      invoiceId: invoiceLines.invoiceId,
      chargingReceiptId: chargingReceiptLines.chargingReceiptId,
    })
    .from(discrepancies)
    .leftJoin(invoiceLines, eq(invoiceLines.id, discrepancies.invoiceLineId))
    .leftJoin(
      chargingReceiptLines,
      eq(chargingReceiptLines.id, discrepancies.chargingReceiptLineId),
    )
    .where(and(isNull(discrepancies.endedAt), isNull(discrepancies.acknowledgedAt)))
  const counts = {
    invoices: new Map<string, number>(),
    chargingReceipts: new Map<string, number>(),
  }
  for (const { invoiceId, chargingReceiptId } of rows) {
    if (invoiceId) counts.invoices.set(invoiceId, (counts.invoices.get(invoiceId) ?? 0) + 1)
    if (chargingReceiptId) {
      counts.chargingReceipts.set(
        chargingReceiptId,
        (counts.chargingReceipts.get(chargingReceiptId) ?? 0) + 1,
      )
    }
  }
  return counts
}

/**
 * A User acknowledges a Discrepancy: "checked, the document stands", with an
 * optional note. It records the User and the time (spec section 11). The
 * Discrepancy stays on the detail page as acknowledged and no longer counts
 * on the badge. Refused for one that has ended or is acknowledged already.
 */
export async function acknowledgeDiscrepancy(
  db: Db,
  id: string,
  note: string,
  user: SessionUser,
  now: Date,
): Promise<void> {
  const acknowledged = await db
    .update(discrepancies)
    .set({ acknowledgedAt: now, acknowledgedBy: user.id, acknowledgementNote: note })
    .where(
      and(
        eq(discrepancies.id, id),
        isNull(discrepancies.endedAt),
        isNull(discrepancies.acknowledgedAt),
      ),
    )
    .returning({ id: discrepancies.id })
  if (acknowledged.length > 0) return
  const [known] = await db
    .select({ id: discrepancies.id })
    .from(discrepancies)
    .where(eq(discrepancies.id, id))
  refuse(known ? 'discrepancyNotOpen' : 'notFound')
}
