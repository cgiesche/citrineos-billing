import { z } from 'zod'
import { invoicing } from '../invoicing/invoices.ts'
import { day, id } from './inputs.ts'
import { postgresErrorCode, procedure, refuse, router } from './trpc.ts'

const service = procedure.use(({ ctx, next }) =>
  next({ ctx: { invoicing: invoicing(ctx.db, ctx) } }),
)

/** A Billing Period: whole days, first and last included. */
const period = z
  .object({ from: day, to: day })
  .refine(({ from, to }) => from <= to, 'the period ends before it starts')

export const invoicesRouter = router({
  list: service
    .input(z.object({ customerId: z.uuid().optional() }).optional())
    .query(({ ctx, input }) => ctx.invoicing.list(input)),

  get: service.input(id).query(({ ctx, input }) => ctx.invoicing.get(input.id)),

  createDraft: service
    .input(z.object({ customerId: z.uuid(), period }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await ctx.invoicing.createDraft(input.customerId, input.period)
      } catch (error) {
        // Another Draft took a Transaction in the same moment: the database refused the line.
        if (postgresErrorCode(error) === '23505') return refuse('noTransactionsForDraft')
        throw error
      }
    }),

  deleteDraft: service.input(id).mutation(({ ctx, input }) => ctx.invoicing.deleteDraft(input.id)),

  /** Pulls the Uninvoiced Transactions of the Draft's period in. */
  refresh: service.input(id).mutation(async ({ ctx, input }) => {
    try {
      return await ctx.invoicing.refreshDraft(input.id)
    } catch (error) {
      // Another Draft took a Transaction in the same moment: nothing was pulled in.
      if (postgresErrorCode(error) === '23505') return { added: 0 }
      throw error
    }
  }),

  /** Removes one Transaction from a Draft; the Draft goes with its last line. */
  removeLine: service
    .input(id.extend({ transactionId: z.uuid() }))
    .mutation(({ ctx, input }) => ctx.invoicing.removeLine(input.id, input.transactionId)),

  /** Issue names the User who did it. */
  issue: service.input(id).mutation(({ ctx, input }) => ctx.invoicing.issue(input.id, ctx.user)),
})
