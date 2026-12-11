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
import { syncFromCitrineos } from '../sync/sync.ts'
import { procedure, refuse, router } from './trpc.ts'

export const syncRouter = router({
  /** The sync by a button: copies what is new in CitrineOS. */
  run: procedure.mutation(async ({ ctx }) => {
    try {
      return await syncFromCitrineos(ctx.db, ctx.citrineos)
    } catch (error) {
      ctx.log.error({ err: error }, 'sync failed')
      return refuse('syncFailed')
    }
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
