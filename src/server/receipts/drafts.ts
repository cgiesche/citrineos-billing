import { and, eq, getTableColumns, inArray, isNull } from 'drizzle-orm'
import { releaseInForce } from '../billing/releases.ts'
import type { Database } from '../db/client.ts'
import {
  assignments,
  chargingReceiptLines,
  chargingReceipts,
  dismissals,
  exemptions,
  transactions,
} from '../db/schema.ts'
import { draftLineOf, linesLeaving } from '../invoicing/draft-lines.ts'

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/**
 * Lets every Charging Receipt Draft follow what has just been written, by the
 * rules of an Invoice Draft (spec section 5.1): it loses the lines whose
 * Transactions are dismissed, exempt, no longer covered by its Assignment or
 * of zero quantity, at once and without a warning, and a Draft that loses its
 * last line is deleted. Blocked lines stay; they are not stored but follow
 * from the copy and the Cost Basis whenever the Draft is shown.
 */
export async function settleChargingReceiptDrafts(
  tx: Transaction,
  timeZone: string,
): Promise<void> {
  // Holds the Drafts, so that none is issued with a line that is about to leave.
  const drafts = await tx
    .select({ id: chargingReceipts.id, assignmentId: chargingReceipts.assignmentId })
    .from(chargingReceipts)
    .where(eq(chargingReceipts.state, 'draft'))
    .orderBy(chargingReceipts.id)
    .for('update')
  if (drafts.length === 0) return

  const lines = await tx
    .select({
      lineId: chargingReceiptLines.id,
      chargingReceiptId: chargingReceiptLines.chargingReceiptId,
      transaction: { ...getTableColumns(transactions), released: releaseInForce },
    })
    .from(chargingReceiptLines)
    .innerJoin(transactions, eq(transactions.id, chargingReceiptLines.transactionId))
    .where(
      inArray(
        chargingReceiptLines.chargingReceiptId,
        drafts.map((draft) => draft.id),
      ),
    )
  const assigned = await tx
    .select()
    .from(assignments)
    .where(
      inArray(
        assignments.id,
        drafts.map((draft) => draft.assignmentId),
      ),
    )
  const exempt = await tx.select().from(exemptions)
  const dismissed = new Set(
    (
      await tx
        .select({ transactionId: dismissals.transactionId })
        .from(dismissals)
        .where(isNull(dismissals.restoredAt))
    ).map((dismissal) => dismissal.transactionId),
  )

  const linesOf = Map.groupBy(lines, (line) => line.chargingReceiptId)
  for (const draft of drafts) {
    const { leaving, draftEmpty } = linesLeaving(linesOf.get(draft.id) ?? [], (line) =>
      draftLineOf(line.transaction, {
        dismissed: dismissed.has(line.transaction.id),
        // A Charging Receipt covers one Assignment, and no other holds a line on it.
        assignments: assigned.filter((assignment) => assignment.id === draft.assignmentId),
        exemptions: exempt,
        // Whether the Cost Basis values a line decides if it is blocked, not if it stays.
        priceVersionsOf: () => [],
        timeZone,
      }),
    )
    if (draftEmpty) {
      await tx
        .delete(chargingReceipts)
        .where(and(eq(chargingReceipts.id, draft.id), eq(chargingReceipts.state, 'draft')))
    } else if (leaving.length > 0) {
      await tx.delete(chargingReceiptLines).where(
        inArray(
          chargingReceiptLines.id,
          leaving.map((line) => line.lineId),
        ),
      )
    }
  }
}
