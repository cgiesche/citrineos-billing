import { and, eq, isNull, not } from 'drizzle-orm'
import { z } from 'zod'
import { transactionConditions } from '../../shared/conditions.ts'
import { dayOf, formatKwh } from '../billing/rules.ts'
import { transactionViews } from '../billing/transaction-views.ts'
import { dismissals, invoiceLines, invoices, transactions } from '../db/schema.ts'
import { id } from './inputs.ts'
import { procedure, refuse, router } from './trpc.ts'

export const transactionsRouter = router({
  /**
   * The copied Transactions, the latest first, each with the condition it is
   * in; optionally only those in one condition.
   */
  list: procedure
    .input(z.object({ condition: z.enum(transactionConditions).optional() }).optional())
    .query(async ({ ctx, input }) =>
      (await transactionViews(ctx.db, ctx.timeZone))
        .filter((transaction) => !input?.condition || transaction.condition === input.condition)
        .map(({ quantityWh, authorization, startedAt, endedAt, ...transaction }) => ({
          ...transaction,
          startedAt: startedAt.toISOString(),
          endedAt: endedAt?.toISOString() ?? null,
          /** The Label of the Authorization; absent without an Authorization. */
          label: authorization?.label ?? null,
          /** The billed quantity in kWh; absent while the readings do not give one. */
          quantity: quantityWh === undefined ? null : formatKwh(quantityWh),
        })),
    ),

  /**
   * The Unassigned list: the Unassigned Transactions grouped by Authorization,
   * by Label. A Transaction without an Authorization is not among them.
   */
  unassigned: procedure.query(async ({ ctx }) => {
    const all = await transactionViews(ctx.db, ctx.timeZone)
    const firstStart = new Map<string, Date>()
    for (const { authorization, startedAt } of all) {
      if (!authorization) continue
      const known = firstStart.get(authorization.id)
      if (!known || startedAt < known) firstStart.set(authorization.id, startedAt)
    }
    const groups = Map.groupBy(
      all.filter((transaction) => transaction.condition === 'unassigned'),
      (transaction) => transaction.authorization?.id,
    )
    return [...groups]
      .flatMap(([, members]) => {
        const authorization = members[0]?.authorization
        if (!authorization) return []
        const starts = members.map(({ startedAt }) => startedAt.getTime())
        const first = firstStart.get(authorization.id)
        return [
          {
            authorization: {
              ...authorization,
              /** The day of its first Transaction: the default start of an Assignment. */
              firstTransactionDay: first ? dayOf(first, ctx.timeZone) : null,
            },
            transactionCount: members.length,
            totalKwh: formatKwh(
              members.reduce((sum, { quantityWh }) => sum + (quantityWh ?? 0), 0),
            ),
            firstUse: new Date(Math.min(...starts)).toISOString(),
            lastUse: new Date(Math.max(...starts)).toISOString(),
          },
        ]
      })
      .sort((a, b) => a.authorization.label.localeCompare(b.authorization.label, 'de'))
  }),

  /**
   * Dismisses a Transaction with a reason, whether or not its Authorization
   * is assigned, and names the User. Not for a Transaction on an issued
   * Invoice. While it is on a Draft, the Draft has to go first: a Draft does
   * not yet lose a line by itself.
   */
  dismiss: procedure
    .input(id.extend({ reason: z.string().trim().min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        // Holds the Transaction, so that no Draft and no second dismissal takes it meanwhile.
        const [transaction] = await tx
          .select({ id: transactions.id })
          .from(transactions)
          .where(eq(transactions.id, input.id))
          .for('update')
        if (!transaction) return refuse('notFound')
        const [line] = await tx
          .select({ state: invoices.state })
          .from(invoiceLines)
          .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
          // A line a cancellation released holds the Transaction no longer.
          .where(and(eq(invoiceLines.transactionId, input.id), not(invoiceLines.released)))
        if (line) {
          return refuse(
            line.state === 'issued' ? 'transactionOnIssuedDocument' : 'transactionOnDraft',
          )
        }
        const inForce = await tx
          .select({ id: dismissals.id })
          .from(dismissals)
          .where(and(eq(dismissals.transactionId, input.id), isNull(dismissals.restoredAt)))
        if (inForce.length > 0) return refuse('transactionAlreadyDismissed')
        await tx.insert(dismissals).values({
          transactionId: input.id,
          reason: input.reason,
          dismissedBy: ctx.user.id,
          dismissedAt: ctx.now(),
        })
      })
    }),

  /** Restores a Dismissed Transaction, and names the User. */
  restore: procedure.input(id).mutation(async ({ ctx, input }) => {
    const restored = await ctx.db
      .update(dismissals)
      .set({ restoredBy: ctx.user.id, restoredAt: ctx.now() })
      .where(and(eq(dismissals.transactionId, input.id), isNull(dismissals.restoredAt)))
      .returning({ id: dismissals.id })
    if (restored.length === 0) refuse('transactionNotDismissed')
  }),
})
