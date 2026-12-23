import { z } from 'zod'
import { chargingReceiptsOf } from '../receipts/charging-receipts.ts'
import { day, id } from './inputs.ts'
import { postgresErrorCode, procedure, refuse, router } from './trpc.ts'

const service = procedure.use(({ ctx, next }) =>
  next({ ctx: { chargingReceipts: chargingReceiptsOf(ctx.db, ctx) } }),
)

/** A span of whole days, first and last included; it is cut into Receipt Periods. */
const span = z
  .object({ from: day, to: day })
  .refine(({ from, to }) => from <= to, 'the period ends before it starts')

export const chargingReceiptsRouter = router({
  list: service
    .input(
      z.object({ customerId: z.uuid().optional(), assignmentId: z.uuid().optional() }).optional(),
    )
    .query(({ ctx, input }) => ctx.chargingReceipts.list(input)),

  get: service.input(id).query(({ ctx, input }) => ctx.chargingReceipts.get(input.id)),

  /**
   * Creates the Drafts of one receipt-only Assignment for a span of days: one
   * per Receipt Period, so two where the span crosses the boundary the
   * Jurisdiction sets.
   */
  createDrafts: service
    .input(z.object({ assignmentId: z.uuid(), period: span }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.chargingReceipts.createDrafts(input.assignmentId, input.period)
      } catch (error) {
        // Another Draft took a Transaction in the same moment: the database refused the line.
        if (postgresErrorCode(error) === '23505') return refuse('noTransactionsForDraft')
        throw error
      }
    }),

  deleteDraft: service
    .input(id)
    .mutation(({ ctx, input }) => ctx.chargingReceipts.deleteDraft(input.id)),

  /** Pulls the Unreceipted Transactions of the Draft's Assignment and period in. */
  refresh: service.input(id).mutation(async ({ ctx, input }) => {
    try {
      return await ctx.chargingReceipts.refreshDraft(input.id)
    } catch (error) {
      // Another Draft took a Transaction in the same moment: nothing was pulled in.
      if (postgresErrorCode(error) === '23505') return { added: 0 }
      throw error
    }
  }),

  /** Removes one Transaction from a Draft; the Draft goes with its last line. */
  removeLine: service
    .input(id.extend({ transactionId: z.uuid() }))
    .mutation(({ ctx, input }) => ctx.chargingReceipts.removeLine(input.id, input.transactionId)),

  /** Issue names the User who did it. */
  issue: service
    .input(id)
    .mutation(({ ctx, input }) => ctx.chargingReceipts.issue(input.id, ctx.user)),

  /**
   * Withdraws an issued Charging Receipt with a mandatory reason, which
   * releases its Transactions; it names the User who did it.
   */
  withdraw: service
    .input(z.object({ id: z.uuid(), reason: z.string().trim().min(1).max(1000) }))
    .mutation(({ ctx, input }) => ctx.chargingReceipts.withdraw(input.id, input.reason, ctx.user)),
})
