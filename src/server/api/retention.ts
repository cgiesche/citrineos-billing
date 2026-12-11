import { z } from 'zod'
import { dayOf } from '../billing/rules.ts'
import { DEFAULT_RETENTION_HORIZON_YEARS } from '../db/schema.ts'
import { retentionHorizonYears, setRetentionHorizonYears } from '../retention/horizon.ts'
import { purging } from '../retention/purge.ts'
import { firstDayTheSyncCopies } from '../retention/retention.ts'
import { userList } from '../retention/users.ts'
import { id } from './inputs.ts'
import { procedure, router } from './trpc.ts'

const ids = z.array(z.uuid()).max(10_000)

/** The retention horizon, the Purge list and the Purge (spec sections 12.2 to 12.4, ADR 0010). */
export const retentionRouter = router({
  /**
   * The retention horizon in years, its default, and the first start day
   * the sync still copies as of today.
   */
  horizon: procedure.query(async ({ ctx }) => {
    const years = await retentionHorizonYears(ctx.db)
    return {
      years,
      defaultYears: DEFAULT_RETENTION_HORIZON_YEARS,
      syncFrom: firstDayTheSyncCopies(dayOf(ctx.now(), ctx.timeZone), years),
    }
  }),

  /** Sets the retention horizon. It names no User. */
  setHorizon: procedure
    .input(z.object({ years: z.number().int().min(0).max(99) }))
    .mutation(({ ctx, input }) => setRetentionHorizonYears(ctx.db, input.years)),

  /** What has passed its Retention Period or the retention horizon. Nothing of it is removed without a Purge. */
  purgeList: procedure.query(({ ctx }) => purging(ctx.db, ctx).list()),

  /** The Purge of what the User selected from the Purge list. It names the User on every stub. */
  purge: procedure
    .input(z.object({ documents: ids, transactions: ids, assignments: ids, exemptions: ids }))
    .mutation(({ ctx, input }) => purging(ctx.db, ctx).purge(input, ctx.user)),
})

/** The read-only User list (spec section 11); only a User without a recorded act can be deleted. */
export const usersRouter = router({
  list: procedure.query(({ ctx }) => userList(ctx.db).list()),

  delete: procedure.input(id).mutation(({ ctx, input }) => userList(ctx.db).delete(input.id)),
})
