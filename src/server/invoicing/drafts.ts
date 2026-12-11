import { and, eq, getTableColumns, inArray, isNull } from 'drizzle-orm'
import { releaseInForce } from '../billing/releases.ts'
import type { Database } from '../db/client.ts'
import {
  assignments,
  dismissals,
  exemptions,
  invoiceLines,
  invoices,
  transactions,
} from '../db/schema.ts'
import { settleChargingReceiptDrafts } from '../receipts/drafts.ts'
import { draftLineOf, linesLeaving } from './draft-lines.ts'
import { tariffResolution } from './tariffs.ts'

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/**
 * Lets every Draft follow what has just been written (spec section 5.1): a
 * Draft loses the lines whose Transactions are dismissed, exempt, no longer
 * assigned to its Customer or of zero quantity, at once and without a
 * warning, and a Draft that loses its last line is deleted. Whatever takes a
 * line away calls this before its transaction ends: a dismissal, a change to
 * an Assignment or an Exemption, a release, a sync. Blocked lines stay; they
 * are not stored but follow from the copy whenever the Draft is shown. The
 * Drafts of both kinds of document follow: Invoices first, then Charging
 * Receipts, always in that order.
 */
export async function settleDrafts(tx: Transaction, timeZone: string): Promise<void> {
  await settleInvoiceDrafts(tx, timeZone)
  await settleChargingReceiptDrafts(tx, timeZone)
}

async function settleInvoiceDrafts(tx: Transaction, timeZone: string): Promise<void> {
  // Holds the Drafts, so that none is issued with a line that is about to leave.
  const drafts = await tx
    .select({ id: invoices.id, customerId: invoices.customerId })
    .from(invoices)
    .where(eq(invoices.state, 'draft'))
    .orderBy(invoices.id)
    .for('update')
  if (drafts.length === 0) return

  const lines = await tx
    .select({
      lineId: invoiceLines.id,
      invoiceId: invoiceLines.invoiceId,
      transaction: { ...getTableColumns(transactions), released: releaseInForce },
    })
    .from(invoiceLines)
    .innerJoin(transactions, eq(transactions.id, invoiceLines.transactionId))
    .where(
      inArray(
        invoiceLines.invoiceId,
        drafts.map((draft) => draft.id),
      ),
    )
  // A Transaction that a receipt-only Assignment covers is on no Invoice Draft.
  const assigned = await tx
    .select()
    .from(assignments)
    .where(eq(assignments.billingMode, 'invoiced'))
  const exempt = await tx.select().from(exemptions)
  const dismissed = new Set(
    (
      await tx
        .select({ transactionId: dismissals.transactionId })
        .from(dismissals)
        .where(isNull(dismissals.restoredAt))
    ).map((dismissal) => dismissal.transactionId),
  )
  const { priceVersionsOf } = await tariffResolution(tx)

  const linesOf = Map.groupBy(lines, (line) => line.invoiceId)
  for (const draft of drafts) {
    const ofCustomer = assigned.filter((assignment) => assignment.customerId === draft.customerId)
    const { leaving, draftEmpty } = linesLeaving(linesOf.get(draft.id) ?? [], (line) =>
      draftLineOf(line.transaction, {
        dismissed: dismissed.has(line.transaction.id),
        assignments: ofCustomer,
        exemptions: exempt,
        priceVersionsOf,
        timeZone,
      }),
    )
    if (draftEmpty) {
      await tx.delete(invoices).where(and(eq(invoices.id, draft.id), eq(invoices.state, 'draft')))
    } else if (leaving.length > 0) {
      await tx.delete(invoiceLines).where(
        inArray(
          invoiceLines.id,
          leaving.map((line) => line.lineId),
        ),
      )
    }
  }
}
