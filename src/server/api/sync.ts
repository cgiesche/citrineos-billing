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
