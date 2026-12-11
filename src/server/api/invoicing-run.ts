import { z } from 'zod'
import { invoicing } from '../invoicing/invoices.ts'
import { preCheck } from '../invoicing/pre-check.ts'
import { logSyncOutcome } from '../sync/poll.ts'
import { day } from './inputs.ts'
import { procedure, router } from './trpc.ts'

const service = procedure.use(({ ctx, next }) =>
  next({ ctx: { invoicing: invoicing(ctx.db, ctx) } }),
)

/** The period of a run: whole days, first and last included. */
const period = z
  .object({ from: day, to: day })
  .refine(({ from, to }) => from <= to, 'the period ends before it starts')

/**
 * The Invoicing run (spec section 7). Only a User starts it, step by step:
 * sync, pre-check, "Create Drafts for a period", then review and Issue.
 * Nothing here runs on a schedule.
 */
export const invoicingRunRouter = router({
  /**
   * The sync a run starts with: the same one as the poll and "Sync now". A
   * sync that did not happen is no refusal here, since the User may go on
   * without it: the answer says how it ended, and the UI warns that
   * Transactions may be missing (spec section 3.2).
   */
  sync: procedure.mutation(async ({ ctx }) => {
    const outcome = await ctx.sync.run()
    logSyncOutcome(ctx.log, 'invoicingRun', outcome)
    return { outcome: outcome.outcome }
  }),

  /** What should be fixed before the Drafts of the period are created, and how many there would be. */
  preCheck: service
    .input(z.object({ period }))
    .query(({ ctx, input }) => preCheck(ctx.db, ctx.invoicing, input.period, ctx.timeZone)),

  /** One Draft per Customer with Uninvoiced Transactions in the period. */
  createDrafts: service
    .input(z.object({ period }))
    .mutation(({ ctx, input }) => ctx.invoicing.createDrafts(input.period)),

  /** Issues every Draft without missing data; each Issue names the User who did it. */
  issueAll: service.mutation(({ ctx }) => ctx.invoicing.issueAll(ctx.user)),
})
