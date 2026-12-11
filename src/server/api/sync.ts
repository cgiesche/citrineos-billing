import { desc, eq } from 'drizzle-orm'
import { billedQuantityWh, formatKwh, labelOf } from '../billing/rules.ts'
import { authorizations, transactions } from '../db/schema.ts'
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
    return rows.map(({ transaction, authorization }) => {
      const quantityWh = billedQuantityWh(transaction)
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
      }
    })
  }),
})
