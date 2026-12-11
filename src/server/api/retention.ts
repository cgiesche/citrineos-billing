import { z } from 'zod'
import { retentionHorizonSetting } from '../retention/horizon-setting.ts'
import { purging } from '../retention/purge.ts'
import { userList } from '../retention/users.ts'
import { id } from './inputs.ts'
import { procedure, router } from './trpc.ts'

const ids = z.array(z.uuid()).max(10_000)

/** The retention horizon, the Purge list and the Purge (spec sections 12.2 to 12.4, ADR 0010). */
export const retentionRouter = router({
  /**
   * The retention horizon in years, its default, the most it can be set to,
   * and the first start day the sync still copies as of today.
   */
  horizon: procedure.query(({ ctx }) => retentionHorizonSetting(ctx.db, ctx).get()),

  /**
   * Sets the retention horizon, to no more than the shortest Retention
   * Period. It names no User.
   */
  setHorizon: procedure
    .input(z.object({ years: z.number().int().min(0).max(99) }))
    .mutation(({ ctx, input }) => retentionHorizonSetting(ctx.db, ctx).set(input.years)),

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
