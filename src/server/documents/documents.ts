import {
  and,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  isNull,
  lt,
  lte,
  or,
  type SQL,
  sql,
  sum,
} from 'drizzle-orm'
import { alias, unionAll } from 'drizzle-orm/pg-core'
import { type DocumentFilter, recentlyIssuedCount } from '../../shared/documents.ts'
import type { Page } from '../../shared/paging.ts'
import type { PriceKind } from '../../shared/price-kind.ts'
import { containing, type Paging, pageOf } from '../api/paging.ts'
import { type Day, dayOf } from '../billing/rules.ts'
import { transactionViews } from '../billing/transaction-views.ts'
import type { Database } from '../db/client.ts'
import {
  assignments,
  chargingReceiptLines,
  chargingReceipts,
  customers,
  discrepancies,
  invoiceLines,
  invoices,
} from '../db/schema.ts'
import type { Instance } from '../instance.ts'
import { type Invoicing, invoicing } from '../invoicing/invoices.ts'
import { type ChargingReceipts, chargingReceiptsOf } from '../receipts/charging-receipts.ts'

/**
 * A document as a list of documents shows it: an Invoice, a Cancellation
 * Invoice or a Charging Receipt, and in the list of a Customer its Drafts.
 */
export type DocumentSummary = {
  type: 'invoice' | 'cancellationInvoice' | 'chargingReceipt'
  id: string
  /** Absent on a Draft, as is its day of Issue. */
  number: string | null
  /**
   * Where it stands: an Invoice is open, paid or cancelled; a Charging
   * Receipt is issued or withdrawn; a Cancellation Invoice is only issued.
   */
  status: 'draft' | 'open' | 'paid' | 'cancelled' | 'issued' | 'withdrawn'
  /** An open Invoice whose due date has passed: a hint, not a status. */
  overdue: boolean
  issuedOn: string | null
  customerId: string
  customerName: string
  customerNumber: number
  period: { from: string; to: string }
  /** Gross on an Invoice; absent on a Charging Receipt with quantity only. */
  totalCents: number | null
  /** The Price Kind, which tells the Invoice Drafts of one period apart. */
  priceKind: PriceKind | null
  /** Of a Charging Receipt: the vehicle it names. */
  vehicleReference: string | null
  /** A Draft with a blocked line. */
  blockedLine: boolean
  /** How many Discrepancies of the document are open: what its badge counts. */
  openDiscrepancies: number
}

/** Which documents a list holds. */
export type DocumentSelection = {
  filter?: DocumentFilter
  customerId?: string
  /** With its Drafts, which are no documents yet. */
  withDrafts?: boolean
  /** Part of the number, of the name of the Customer or of the Customer Number. */
  search?: string
  /** The days of Issue, both included; a Draft has none. */
  issuedFrom?: Day
  issuedTo?: Day
}

const cancellation = alias(invoices, 'cancellation')

/** An Invoice that is neither paid nor cancelled, as `paymentStatus` says it. */
const isOpen = and(
  eq(invoices.state, 'issued'),
  isNull(invoices.cancelsInvoiceId),
  isNull(cancellation.id),
  isNull(invoices.paidOn),
)

/** The documents of a selection, both types as one: what they are ordered by, and no content. */
function documentKeys(
  db: Database,
  {
    filter = 'all',
    customerId,
    withDrafts = false,
    search,
    issuedFrom,
    issuedTo,
  }: DocumentSelection,
) {
  const pattern = search ? containing(search) : undefined
  const within = (table: typeof invoices | typeof chargingReceipts, frozenName: SQL): SQL[] =>
    [
      withDrafts ? undefined : eq(table.state, 'issued'),
      customerId ? eq(customers.id, customerId) : undefined,
      issuedFrom ? gte(table.issuedOn, issuedFrom) : undefined,
      issuedTo ? lte(table.issuedOn, issuedTo) : undefined,
      !pattern
        ? undefined
        : customerId
          ? // Name and Customer Number are those of every document of the Customer.
            ilike(table.number, pattern)
          : or(
              ilike(table.number, pattern),
              // As the list names the Customer: an issued document as it was at Issue.
              ilike(sql`coalesce(${frozenName}, ${customers.name})`, pattern),
              ilike(sql`${customers.customerNumber}::text`, pattern),
            ),
    ].filter((each) => each !== undefined)
  const notAcknowledged = and(isNull(discrepancies.endedAt), isNull(discrepancies.acknowledgedAt))
  const ofInvoices = db
    .select({
      type: sql<'invoice' | 'chargingReceipt'>`'invoice'`.as('type'),
      id: invoices.id,
      number: invoices.number,
      issuedAt: invoices.issuedAt,
      createdAt: invoices.createdAt,
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .leftJoin(cancellation, eq(cancellation.cancelsInvoiceId, invoices.id))
    .where(
      and(
        ...within(invoices, sql`${invoices.buyer}->>'name'`),
        filter === 'chargingReceipts' ? sql`false` : undefined,
        filter === 'open' ? isOpen : undefined,
        filter === 'toCheck'
          ? exists(
              db
                .select({ one: sql`1` })
                .from(invoiceLines)
                .innerJoin(discrepancies, eq(discrepancies.invoiceLineId, invoiceLines.id))
                .where(and(eq(invoiceLines.invoiceId, invoices.id), notAcknowledged)),
            )
          : undefined,
      ),
    )
  const ofReceipts = db
    .select({
      type: sql<'invoice' | 'chargingReceipt'>`'chargingReceipt'`.as('type'),
      id: chargingReceipts.id,
      number: chargingReceipts.number,
      issuedAt: chargingReceipts.issuedAt,
      createdAt: chargingReceipts.createdAt,
    })
    .from(chargingReceipts)
    .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
    .innerJoin(customers, eq(customers.id, assignments.customerId))
    .where(
      and(
        ...within(chargingReceipts, sql`${chargingReceipts.customer}->>'name'`),
        // A Charging Receipt has no payment status.
        filter === 'invoices' || filter === 'open' ? sql`false` : undefined,
        filter === 'toCheck'
          ? exists(
              db
                .select({ one: sql`1` })
                .from(chargingReceiptLines)
                .innerJoin(
                  discrepancies,
                  eq(discrepancies.chargingReceiptLineId, chargingReceiptLines.id),
                )
                .where(
                  and(
                    eq(chargingReceiptLines.chargingReceiptId, chargingReceipts.id),
                    notAcknowledged,
                  ),
                ),
            )
          : undefined,
      ),
    )
  return unionAll(ofInvoices, ofReceipts).as('documents')
}

const documentOf = {
  invoice: (invoice: Awaited<ReturnType<Invoicing['list']>>[number]): DocumentSummary => ({
    type: invoice.kind,
    id: invoice.id,
    number: invoice.number,
    status: invoice.state === 'issued' ? (invoice.payment?.status ?? 'issued') : invoice.state,
    overdue: invoice.payment?.overdue ?? false,
    issuedOn: invoice.issuedOn,
    customerId: invoice.customerId,
    customerName: invoice.customerName,
    customerNumber: invoice.customerNumber,
    period: invoice.period,
    totalCents: invoice.totalGrossCents,
    priceKind: invoice.priceKind,
    vehicleReference: null,
    blockedLine: invoice.blockedLine,
    openDiscrepancies: invoice.openDiscrepancies,
  }),
  chargingReceipt: (
    receipt: Awaited<ReturnType<ChargingReceipts['list']>>[number],
  ): DocumentSummary => ({
    type: 'chargingReceipt',
    id: receipt.id,
    number: receipt.number,
    status: receipt.state,
    overdue: false,
    issuedOn: receipt.issuedOn,
    customerId: receipt.customerId,
    customerName: receipt.customerName,
    customerNumber: receipt.customerNumber,
    period: receipt.period,
    totalCents: receipt.totalCents,
    priceKind: null,
    vehicleReference: receipt.vehicleReference,
    blockedLine: receipt.blockedLine,
    openDiscrepancies: receipt.openDiscrepancies,
  }),
}

async function documentCount(db: Database, selection: DocumentSelection): Promise<number> {
  const [row] = await db.select({ count: count() }).from(documentKeys(db, selection))
  return row?.count ?? 0
}

/**
 * Some documents of a selection, both types as one list: Drafts first where it
 * holds them, then the latest issued first. The database picks them; only
 * those are read in full.
 */
async function documentsOf(
  db: Database,
  instance: Instance,
  selection: DocumentSelection,
  { limit, offset = 0 }: { limit: number; offset?: number },
): Promise<DocumentSummary[]> {
  const keys = documentKeys(db, selection)
  const picked = await db
    .select()
    .from(keys)
    // Descending, nulls come first: a Draft has no moment of Issue.
    .orderBy(desc(keys.issuedAt), desc(keys.number), desc(keys.createdAt), desc(keys.id))
    .limit(limit)
    .offset(offset)
  const idsOf = (wanted: 'invoice' | 'chargingReceipt') =>
    picked.filter(({ type }) => type === wanted).map(({ id }) => id)
  const documents = [
    ...(await invoicing(db, instance).list({ ids: idsOf('invoice') })).map(documentOf.invoice),
    ...(await chargingReceiptsOf(db, instance).list({ ids: idsOf('chargingReceipt') })).map(
      documentOf.chargingReceipt,
    ),
  ]
  const byId = new Map(documents.map((document) => [document.id, document]))
  // One deleted since it was picked is left out.
  return picked.flatMap(({ id }) => byId.get(id) ?? [])
}

/** One page of the documents of a selection (spec sections 14.1 and 14.4). */
export async function documentPage(
  db: Database,
  instance: Instance,
  { page, size, ...selection }: DocumentSelection & Paging,
): Promise<Page<DocumentSummary>> {
  return pageOf({ page, size }, await documentCount(db, selection), (span) =>
    documentsOf(db, instance, selection, span),
  )
}

/**
 * How a Customer stands (spec section 14.1): what it still has to pay, and the
 * document issued to it last.
 */
export async function customerKeyFigures(db: Database, instance: Instance, customerId: string) {
  const today = dayOf(instance.now(), instance.timeZone)
  const [open] = await db
    .select({
      invoices: count(),
      overdue: count(sql`CASE WHEN ${lt(invoices.dueOn, today)} THEN 1 END`),
      cents: sum(invoices.totalGrossCents).mapWith(Number),
    })
    .from(invoices)
    .leftJoin(cancellation, eq(cancellation.cancelsInvoiceId, invoices.id))
    .where(and(eq(invoices.customerId, customerId), isOpen))
  const [last] = await documentsOf(db, instance, { customerId }, { limit: 1 })
  return {
    openInvoices: open?.invoices ?? 0,
    overdueInvoices: open?.overdue ?? 0,
    openCents: open?.cents ?? 0,
    lastDocument: last
      ? { type: last.type, id: last.id, number: last.number, issuedOn: last.issuedOn }
      : null,
  }
}

/**
 * What the Overview shows besides the Unassigned list (spec section 14.1):
 * the count behind each tile, and the documents issued most recently.
 */
export async function overview(db: Database, instance: Instance) {
  const transactions = await transactionViews(db, instance, {
    conditions: ['unassigned', 'held', 'ofArchivedCustomer'],
  })
  const inCondition = (condition: (typeof transactions)[number]['condition']) =>
    transactions.filter((transaction) => transaction.condition === condition).length
  return {
    counts: {
      unassignedTransactions: inCondition('unassigned'),
      heldTransactions: inCondition('held'),
      /** The Drafts of both document types. */
      draftsToReview:
        (await db.$count(invoices, eq(invoices.state, 'draft'))) +
        (await db.$count(chargingReceipts, eq(chargingReceipts.state, 'draft'))),
      /** Overdue ones included: overdue is a hint on an open Invoice. */
      openInvoices: await documentCount(db, { filter: 'open' }),
      /** The issued documents with a Discrepancy that is not acknowledged. */
      documentsToCheck: await documentCount(db, { filter: 'toCheck' }),
      transactionsOfArchivedCustomers: inCondition('ofArchivedCustomer'),
    },
    recentlyIssued: await documentsOf(db, instance, {}, { limit: recentlyIssuedCount }),
  }
}
