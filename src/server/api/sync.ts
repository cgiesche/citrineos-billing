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
