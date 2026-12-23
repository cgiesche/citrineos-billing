import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm'
import { blockingConditions, removable, removalOf } from '../billing/customer-removal.ts'
import { dayOf, formatKwh } from '../billing/rules.ts'
import { transactionViews } from '../billing/transaction-views.ts'
import type { Db } from '../db/client.ts'
import { assignments, chargingReceipts, customers, invoices } from '../db/schema.ts'
import type { Instance } from '../instance.ts'
import { id } from './inputs.ts'
import { procedure, refuse } from './trpc.ts'

/**
 * How a Customer is taken out of use as of now (spec section 12.1): deleted
 * while no document was ever issued to it, otherwise archived, with the
 * Drafts and Transactions an archiving waits for.
 */
export async function removalView(
  db: Db,
  clock: Pick<Instance, 'timeZone' | 'jurisdiction'>,
  customerId: string,
) {
  const invoiceRows = await db
    .select({
      id: invoices.id,
      state: invoices.state,
      from: invoices.periodFrom,
      to: invoices.periodTo,
    })
    .from(invoices)
    .where(eq(invoices.customerId, customerId))
  const receiptRows = await db
    .select({
      id: chargingReceipts.id,
      state: chargingReceipts.state,
      from: chargingReceipts.periodFrom,
      to: chargingReceipts.periodTo,
    })
    .from(chargingReceipts)
    .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
    .where(eq(assignments.customerId, customerId))
  const documents = [
    ...invoiceRows.map((row) => ({ kind: 'invoice' as const, ...row })),
    ...receiptRows.map((row) => ({ kind: 'chargingReceipt' as const, ...row })),
  ]
  // A cancelled Invoice, its Cancellation Invoice and a withdrawn Charging Receipt count: each is kept.
  const issuedDocuments = documents.filter((document) => document.state === 'issued').length
  // Only an archiving waits for Transactions.
  const waitedFor =
    issuedDocuments === 0
      ? []
      : await transactionViews(db, clock, { customerId, conditions: blockingConditions })
  return removalOf({
    issuedDocuments,
    drafts: documents
      .filter((document) => document.state === 'draft')
      .map(({ kind, id: draftId, from, to }) => ({ kind, id: draftId, period: { from, to } }))
      .sort((a, b) => a.period.from.localeCompare(b.period.from) || a.id.localeCompare(b.id)),
    transactions: waitedFor.map((transaction) => ({
      id: transaction.id,
      startedAt: transaction.startedAt.toISOString(),
      stationName: transaction.stationName,
      label: transaction.authorization?.label ?? null,
      /** The billed quantity in kWh; absent while the readings do not give one. */
      quantity: transaction.quantityWh === undefined ? null : formatKwh(transaction.quantityWh),
      condition: transaction.condition,
    })),
  })
}

/**
 * Refuses what would give an Archived Customer something new: an Assignment
 * or a Draft (spec section 12.1). The Customer is held until the transaction
 * ends, so that it is not archived meanwhile.
 */
export async function refuseArchivedCustomer(db: Db, customerId: string): Promise<void> {
  const [customer] = await db
    .select({ archivedAt: customers.archivedAt })
    .from(customers)
    .where(eq(customers.id, customerId))
    .for('share')
  if (!customer) return refuse('notFound')
  if (customer.archivedAt) return refuse('customerArchived')
}

/** Deleting, archiving and restoring a Customer (spec section 12.1, ADR 0010); any User may do each. */
export const customerRemovalProcedures = {
  /**
   * Deletes a Customer who never received a document: the Customer, its
   * Assignments and its Drafts go, and its Transactions are Unassigned
   * Transactions again. Its Customer Number stays unused.
   */
  delete: procedure.input(id).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      // Holds the Customer, so that it gets no Draft meanwhile, and so no document.
      const [customer] = await tx
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, input.id))
        .for('update')
      if (!customer) return refuse('notFound')
      const removal = await removalView(tx, ctx, input.id)
      if (removal.kind !== 'delete') return refuse('customerHasIssuedDocuments')
      const ofCustomer = tx
        .select({ id: assignments.id })
        .from(assignments)
        .where(eq(assignments.customerId, input.id))
      await tx.delete(invoices).where(eq(invoices.customerId, input.id))
      await tx.delete(chargingReceipts).where(inArray(chargingReceipts.assignmentId, ofCustomer))
      await tx.delete(assignments).where(eq(assignments.customerId, input.id))
      await tx.delete(customers).where(eq(customers.id, input.id))
    })
  }),

  /**
   * Makes a Customer with issued documents an Archived Customer. Refused
   * while it has a Draft or a Transaction that could still reach a document,
   * which `customers.get` lists. All its Assignments end with the archiving
   * day; one that has not begun is deleted. Master data stays as it is.
   */
  archive: procedure.input(id).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      // Holds the Customer, so that it gets no Assignment and no Draft meanwhile.
      const [customer] = await tx
        .select({ archivedAt: customers.archivedAt })
        .from(customers)
        .where(eq(customers.id, input.id))
        .for('update')
      if (!customer) return refuse('notFound')
      if (customer.archivedAt) return refuse('customerArchived')
      const removal = await removalView(tx, ctx, input.id)
      if (removal.kind === 'delete') return refuse('customerWithoutIssuedDocuments')
      if (!removable(removal)) return refuse('customerArchiveBlocked')
      const today = dayOf(ctx.now(), ctx.timeZone)
      await tx
        .delete(assignments)
        .where(and(eq(assignments.customerId, input.id), gt(assignments.validFrom, today)))
      await tx
        .update(assignments)
        .set({ validTo: today })
        .where(
          and(
            eq(assignments.customerId, input.id),
            or(isNull(assignments.validTo), gt(assignments.validTo, today)),
          ),
        )
      await tx.update(customers).set({ archivedAt: ctx.now() }).where(eq(customers.id, input.id))
    })
  }),

  /** Restores an Archived Customer. Its ended Assignments stay ended. */
  restore: procedure.input(id).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      const [customer] = await tx
        .select({ archivedAt: customers.archivedAt })
        .from(customers)
        .where(eq(customers.id, input.id))
        .for('update')
      if (!customer) return refuse('notFound')
      if (!customer.archivedAt) return refuse('customerNotArchived')
      await tx.update(customers).set({ archivedAt: null }).where(eq(customers.id, input.id))
    })
  }),
}
