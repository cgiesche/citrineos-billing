import { and, eq, isNull, not } from 'drizzle-orm'
import { z } from 'zod'
import { transactionConditions } from '../../shared/conditions.ts'
import { releaseInForce } from '../billing/releases.ts'
import { dayOf, formatKwh, holdReasonOf, releasable } from '../billing/rules.ts'
import { transactionViews } from '../billing/transaction-views.ts'
import type { Database } from '../db/client.ts'
import {
  chargingReceiptLines,
  chargingReceipts,
  dismissals,
  invoiceLines,
  invoices,
  releases,
  transactions,
} from '../db/schema.ts'
import { settleDrafts } from '../invoicing/drafts.ts'
import { id } from './inputs.ts'
import { procedure, refuse, router } from './trpc.ts'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

const reason = z.string().trim().min(1).max(500)

/**
 * The state of the Invoice or the Charging Receipt a Transaction is on, if it
 * is on one. It holds that document, so that a Draft is not issued before the
 * transaction ends.
 */
async function documentOf(tx: Tx, transactionId: string) {
  const [line] = await tx
    .select({ state: invoices.state })
    .from(invoiceLines)
    .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
    // A line a cancellation released holds the Transaction no longer.
    .where(and(eq(invoiceLines.transactionId, transactionId), not(invoiceLines.released)))
    .for('update', { of: invoices })
  if (line) return line.state
  const [receiptLine] = await tx
    .select({ state: chargingReceipts.state })
    .from(chargingReceiptLines)
    .innerJoin(chargingReceipts, eq(chargingReceipts.id, chargingReceiptLines.chargingReceiptId))
    .where(
      and(
        eq(chargingReceiptLines.transactionId, transactionId),
        not(chargingReceiptLines.released),
      ),
    )
    .for('update', { of: chargingReceipts })
  return receiptLine?.state
}

/**
 * Dismisses one Transaction. Not for a Transaction on an issued Invoice. A
 * Draft that holds it loses the line at once and without a warning (spec
 * section 5.1).
 */
async function dismiss(
  tx: Tx,
  input: { id: string; reason: string },
  by: { userId: string; at: Date },
  timeZone: string,
) {
  // Holds the Transaction, so that no Draft and no second dismissal takes it meanwhile.
  const [transaction] = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(eq(transactions.id, input.id))
    .for('update')
  if (!transaction) return refuse('notFound')
  if ((await documentOf(tx, input.id)) === 'issued') return refuse('transactionOnIssuedDocument')
  const inForce = await tx
    .select({ id: dismissals.id })
    .from(dismissals)
    .where(and(eq(dismissals.transactionId, input.id), isNull(dismissals.restoredAt)))
  if (inForce.length > 0) return refuse('transactionAlreadyDismissed')
  await tx.insert(dismissals).values({
    transactionId: input.id,
    reason: input.reason,
    dismissedBy: by.userId,
    dismissedAt: by.at,
  })
  await settleDrafts(tx, timeZone)
}

export const transactionsRouter = router({
  /**
   * The copied Transactions, the latest first, each with the condition it is
   * in; optionally only those in one condition.
   */
  list: procedure
    .input(z.object({ condition: z.enum(transactionConditions).optional() }).optional())
    .query(async ({ ctx, input }) =>
      (await transactionViews(ctx.db, ctx))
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
   * by Label, and after them those without an Authorization grouped by the raw
   * token CitrineOS recorded, the ones without any last (spec section 14.1).
   */
  unassigned: procedure.query(async ({ ctx }) => {
    const all = await transactionViews(ctx.db, ctx)
    const firstStart = new Map<string, Date>()
    for (const { authorization, startedAt } of all) {
      if (!authorization) continue
      const known = firstStart.get(authorization.id)
      if (!known || startedAt < known) firstStart.set(authorization.id, startedAt)
    }
    const groups = Map.groupBy(
      all.filter((transaction) => transaction.condition === 'unassigned'),
      ({ authorization, rawToken }) =>
        // A raw token can read like anything: the kind of key keeps the two apart.
        JSON.stringify(authorization ? ['authorization', authorization.id] : ['token', rawToken]),
    )
    return [...groups.values()]
      .flatMap((members) => {
        const [one] = members
        if (!one) return []
        const starts = members.map(({ startedAt }) => startedAt.getTime())
        const first = one.authorization && firstStart.get(one.authorization.id)
        return [
          {
            /** Absent for Transactions without an Authorization, which can only be dismissed. */
            authorization: one.authorization && {
              ...one.authorization,
              /** The day of its first Transaction: the default start of an Assignment. */
              firstTransactionDay: first ? dayOf(first, ctx.timeZone) : null,
            },
            /** Without an Authorization: the raw token of the group, where CitrineOS recorded one. */
            rawToken: one.authorization ? null : one.rawToken,
            transactionCount: members.length,
            totalKwh: formatKwh(
              members.reduce((sum, { quantityWh }) => sum + (quantityWh ?? 0), 0),
            ),
            firstUse: new Date(Math.min(...starts)).toISOString(),
            lastUse: new Date(Math.max(...starts)).toISOString(),
          },
        ]
      })
      .sort((a, b) => {
        if (a.authorization && b.authorization)
          return a.authorization.label.localeCompare(b.authorization.label, 'de')
        if (a.authorization || b.authorization) return a.authorization ? -1 : 1
        if (a.rawToken === null || b.rawToken === null)
          return Number(a.rawToken === null) - Number(b.rawToken === null)
        return a.rawToken.localeCompare(b.rawToken, 'de')
      })
  }),

  /**
   * Dismisses a Transaction with a reason, whether or not its Authorization
   * is assigned, and names the User.
   */
  dismiss: procedure.input(id.extend({ reason })).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction((tx) =>
      dismiss(tx, input, { userId: ctx.user.id, at: ctx.now() }, ctx.timeZone),
    )
  }),

  /**
   * Dismisses every Unassigned Transaction without an Authorization that has
   * the given raw token, or none: a group of the Unassigned list, for which
   * nothing else can be done. All of them or none, with one reason.
   */
  dismissWithoutAuthorization: procedure
    .input(z.object({ rawToken: z.string().nullable(), reason }))
    .mutation(async ({ ctx, input }) => {
      const group = (await transactionViews(ctx.db, ctx)).filter(
        (transaction) =>
          transaction.condition === 'unassigned' &&
          !transaction.authorization &&
          transaction.rawToken === input.rawToken,
      )
      if (group.length === 0) return refuse('notFound')
      const by = { userId: ctx.user.id, at: ctx.now() }
      await ctx.db.transaction(async (tx) => {
        for (const { id } of group)
          await dismiss(tx, { id, reason: input.reason }, by, ctx.timeZone)
      })
    }),

  /**
   * Releases a Held Transaction: accepts the reading difference as its
   * quantity, and names the User. Only with both readings, and only when the
   * end reading is not below the start reading. The release names the readings
   * it accepts; no quantity is entered (spec sections 2.8 and 2.9).
   */
  release: procedure.input(id).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      // Holds the Transaction, so that no sync changes the readings meanwhile.
      const [transaction] = await tx
        .select({
          meterStartWh: transactions.meterStartWh,
          meterStopWh: transactions.meterStopWh,
          citrineosTotalKwh: transactions.citrineosTotalKwh,
          released: releaseInForce,
        })
        .from(transactions)
        .where(eq(transactions.id, input.id))
        .for('update')
      if (!transaction) return refuse('notFound')
      // An issued Invoice has frozen the Transaction.
      if ((await documentOf(tx, input.id)) === 'issued')
        return refuse('transactionOnIssuedDocument')
      const held = holdReasonOf(transaction)
      if (!held || transaction.released) return refuse('transactionNotHeld')
      const { meterStartWh, meterStopWh } = transaction
      if (!releasable(held) || meterStartWh === null || meterStopWh === null)
        return refuse('transactionNotReleasable')
      await tx.insert(releases).values({
        transactionId: input.id,
        meterStartWh,
        meterStopWh,
        releasedBy: ctx.user.id,
        releasedAt: ctx.now(),
      })
      // On a Draft its blocked line has an amount again; a quantity of zero leaves the Draft.
      await settleDrafts(tx, ctx.timeZone)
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
