import { type DocumentFilter, recentlyIssuedCount } from '../../shared/documents.ts'
import { transactionViews } from '../billing/transaction-views.ts'
import type { Database } from '../db/client.ts'
import type { Invoicing } from '../invoicing/invoices.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import type { ChargingReceipts } from '../receipts/charging-receipts.ts'

/**
 * An issued document as the Documents list shows it: an Invoice, a
 * Cancellation Invoice or a Charging Receipt. A Draft is no document yet.
 */
export type DocumentSummary = {
  type: 'invoice' | 'cancellationInvoice' | 'chargingReceipt'
  id: string
  number: string
  /**
   * Where it stands: an Invoice is open, paid or cancelled; a Charging
   * Receipt is issued or withdrawn; a Cancellation Invoice is only issued.
   */
  status: 'open' | 'paid' | 'cancelled' | 'issued' | 'withdrawn'
  /** An open Invoice whose due date has passed: a hint, not a status. */
  overdue: boolean
  issuedOn: string
  issuedAt: string
  customerId: string
  customerName: string
  customerNumber: number
  period: { from: string; to: string }
  /** Gross on an Invoice; absent on a Charging Receipt with quantity only. */
  totalCents: number | null
  /** Of a Charging Receipt: the vehicle it names. */
  vehicleReference: string | null
  /** How many Discrepancies of the document are open: what its badge counts. */
  openDiscrepancies: number
}

type Services = { invoicing: Invoicing; chargingReceipts: ChargingReceipts }

const matches: Record<DocumentFilter, (document: DocumentSummary) => boolean> = {
  all: () => true,
  invoices: ({ type }) => type !== 'chargingReceipt',
  chargingReceipts: ({ type }) => type === 'chargingReceipt',
  open: ({ status }) => status === 'open',
  toCheck: ({ openDiscrepancies }) => openDiscrepancies > 0,
}

type Listed = {
  invoices: Awaited<ReturnType<Invoicing['list']>>
  receipts: Awaited<ReturnType<ChargingReceipts['list']>>
}

/** The issued documents among what both lists hold, the latest issued first. */
function issuedOf({ invoices, receipts }: Listed): DocumentSummary[] {
  const documents: DocumentSummary[] = []
  for (const invoice of invoices) {
    if (invoice.state === 'draft' || !invoice.number || !invoice.issuedOn || !invoice.issuedAt) {
      continue
    }
    documents.push({
      type: invoice.kind,
      id: invoice.id,
      number: invoice.number,
      status: invoice.state === 'cancelled' ? 'cancelled' : (invoice.payment?.status ?? 'issued'),
      overdue: invoice.payment?.overdue ?? false,
      issuedOn: invoice.issuedOn,
      issuedAt: invoice.issuedAt.toISOString(),
      customerId: invoice.customerId,
      customerName: invoice.customerName,
      customerNumber: invoice.customerNumber,
      period: invoice.period,
      totalCents: invoice.totalGrossCents,
      vehicleReference: null,
      openDiscrepancies: invoice.openDiscrepancies,
    })
  }
  for (const receipt of receipts) {
    if (receipt.state === 'draft' || !receipt.number || !receipt.issuedOn || !receipt.issuedAt) {
      continue
    }
    documents.push({
      type: 'chargingReceipt',
      id: receipt.id,
      number: receipt.number,
      status: receipt.state,
      overdue: false,
      issuedOn: receipt.issuedOn,
      issuedAt: receipt.issuedAt.toISOString(),
      customerId: receipt.customerId,
      customerName: receipt.customerName,
      customerNumber: receipt.customerNumber,
      period: receipt.period,
      totalCents: receipt.totalCents,
      vehicleReference: receipt.vehicleReference,
      openDiscrepancies: receipt.openDiscrepancies,
    })
  }
  return documents.sort(
    (a, b) => b.issuedAt.localeCompare(a.issuedAt) || b.number.localeCompare(a.number),
  )
}

/**
 * The Documents list (spec section 14.1): every issued document of both
 * types as one list, the latest issued first, optionally only those a filter
 * names and only those of one Customer.
 */
export async function documentList(
  { invoicing, chargingReceipts }: Services,
  { filter = 'all', customerId }: { filter?: DocumentFilter; customerId?: string } = {},
): Promise<DocumentSummary[]> {
  const listed = {
    invoices: await invoicing.list({ customerId }),
    receipts: await chargingReceipts.list({ customerId }),
  }
  return issuedOf(listed).filter(matches[filter])
}

/**
 * How a Customer stands (spec section 14.1): what it still has to pay, and the
 * document issued to it last.
 */
export async function customerKeyFigures(services: Services, customerId: string) {
  const documents = await documentList(services, { customerId })
  const open = documents.filter(matches.open)
  const [last] = documents
  return {
    openInvoices: open.length,
    overdueInvoices: open.filter(({ overdue }) => overdue).length,
    openCents: open.reduce((sum, { totalCents }) => sum + (totalCents ?? 0), 0),
    lastDocument: last
      ? { type: last.type, id: last.id, number: last.number, issuedOn: last.issuedOn }
      : null,
  }
}

/**
 * What the Overview shows besides the Unassigned list (spec section 14.1):
 * the count behind each tile, and the documents issued most recently.
 */
export async function overview(
  db: Database,
  { invoicing, chargingReceipts }: Services,
  clock: { timeZone: string; jurisdiction: Jurisdiction },
) {
  const listed = {
    invoices: await invoicing.list(),
    receipts: await chargingReceipts.list(),
  }
  const documents = issuedOf(listed)
  const transactions = await transactionViews(db, clock)
  const inCondition = (condition: (typeof transactions)[number]['condition']) =>
    transactions.filter((transaction) => transaction.condition === condition).length
  const drafts = [...listed.invoices, ...listed.receipts].filter(({ state }) => state === 'draft')
  return {
    counts: {
      unassignedTransactions: inCondition('unassigned'),
      heldTransactions: inCondition('held'),
      /** The Drafts of both document types. */
      draftsToReview: drafts.length,
      /** Overdue ones included: overdue is a hint on an open Invoice. */
      openInvoices: documents.filter(matches.open).length,
      /** The issued documents with a Discrepancy that is not acknowledged. */
      documentsToCheck: documents.filter(matches.toCheck).length,
      transactionsOfArchivedCustomers: inCondition('ofArchivedCustomer'),
    },
    recentlyIssued: documents.slice(0, recentlyIssuedCount),
  }
}
