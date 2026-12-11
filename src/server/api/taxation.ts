import { z } from 'zod'
import { referenceValueSettings, taxRegimeSettingsOf } from '../invoicing/taxation.ts'
import { day, id } from './inputs.ts'
import { procedure, router } from './trpc.ts'

const regimes = procedure.use(({ ctx, next }) =>
  next({ ctx: { regimes: taxRegimeSettingsOf(ctx.db, ctx) } }),
)

/** The Tax Regime as a dated setting of the Operator. Changing it names no User. */
export const taxRegimeRouter = router({
  get: regimes.query(({ ctx }) => ctx.regimes.get()),

  set: regimes
    .input(z.object({ validFrom: day, taxRegime: z.string().max(50) }))
    .mutation(({ ctx, input }) => ctx.regimes.set(input)),

  remove: regimes
    .input(z.object({ validFrom: day }))
    .mutation(({ ctx, input }) => ctx.regimes.remove(input.validFrom)),
})

const values = procedure.use(({ ctx, next }) =>
  next({ ctx: { values: referenceValueSettings(ctx.db, ctx) } }),
)

export const referenceValuesRouter = router({
  /** Every Reference Value the release ships, with the Overrides beside them. */
  list: values.query(({ ctx }) => ctx.values.list()),

  /**
   * Creates an Override: a number, never a rule or a text, in the unit of
   * its series, from a day on or for a calendar year, with a reason. It names
   * the User.
   */
  createOverride: values
    .input(
      z.object({
        series: z.string().max(50),
        validFrom: day,
        value: z.number().int().min(0).max(100_000_000),
        reason: z.string().trim().min(1).max(500),
      }),
    )
    .mutation(({ ctx, input }) => ctx.values.createOverride(input, ctx.user)),

  /** Removing an Override names the User. */
  removeOverride: values
    .input(id)
    .mutation(({ ctx, input }) => ctx.values.removeOverride(input.id, ctx.user)),
})
