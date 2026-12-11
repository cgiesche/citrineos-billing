import { desc, eq } from 'drizzle-orm'
import {
  assignmentCovering,
  billedQuantityWh,
  dayOf,
  formatKwh,
  labelOf,
  priceVersionFor,
} from '../billing/rules.ts'
import { assignments, authorizations, transactions } from '../db/schema.ts'
import { tariffResolution } from '../invoicing/tariffs.ts'
import { logSyncOutcome } from '../sync/poll.ts'
import { procedure, refuse, router } from './trpc.ts'

export const syncRouter = router({
  /**
   * "Sync now": the same sync as the background poll. It carries no User:
   * whoever pressed the button, the sync is the system's.
   */
  run: procedure.mutation(async ({ ctx }) => {
    const outcome = await ctx.sync.run()
    logSyncOutcome(ctx.log, 'syncNow', outcome)
    switch (outcome.outcome) {
      case 'done': {
        const { outcome: _, ...copied } = outcome
        return copied
      }
      case 'running':
        return refuse('syncRunning')
      case 'schemaMismatch':
        return refuse('syncSchemaMismatch')
      case 'failed':
        return refuse('syncFailed')
    }
  }),

  /** When the last sync succeeded, and why the latest one changed nothing if it did not. */
  status: procedure.query(async ({ ctx }) => {
    const { lastSuccessAt, stale, problem } = await ctx.sync.status()
    return { lastSuccessAt: lastSuccessAt?.toISOString() ?? null, stale, problem }
  }),
})

export const transactionsRouter = router({
  /** The copied Transactions, the latest first. */
  list: procedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({ transaction: transactions, authorization: authorizations })
      .from(transactions)
      .leftJoin(authorizations, eq(authorizations.id, transactions.authorizationId))
      .orderBy(desc(transactions.startedAt))
    const assigned = await ctx.db.select().from(assignments)
    const tariffs = await tariffResolution(ctx.db)
    return rows.map(({ transaction, authorization }) => {
      const quantityWh = billedQuantityWh(transaction)
      const startDay = dayOf(transaction.startedAt, ctx.timeZone)
      const assignment = assignmentCovering(assigned, transaction.authorizationId, startDay)
      return {
        id: transaction.id,
        citrineosTransactionId: transaction.citrineosTransactionId,
        startedAt: transaction.startedAt.toISOString(),
        endedAt: transaction.endedAt?.toISOString() ?? null,
        stationName: transaction.stationName,
        label: authorization ? labelOf(authorization) : null,
        meterStartWh: transaction.meterStartWh,
        meterStopWh: transaction.meterStopWh,
        /** The billed quantity in kWh; absent while the readings do not give one. */
        quantity: quantityWh === undefined ? null : formatKwh(quantityWh),
        /**
         * Not priceable (spec section 2.9): an Assignment covers its start day,
         * it has a quantity, and the Tariff of the Assignment has no Price
         * Version for that day. It reaches no new Draft until there is one.
         */
        notPriceable:
          assignment !== undefined &&
          (quantityWh ?? 0) > 0 &&
          priceVersionFor(startDay, tariffs.priceVersionsOf(assignment)) === undefined,
      }
    })
  }),
})
