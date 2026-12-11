import { z } from 'zod'
import { acknowledgeDiscrepancy } from '../discrepancies/discrepancies.ts'
import { procedure, router } from './trpc.ts'

export const discrepanciesRouter = router({
  /**
   * Acknowledges a Discrepancy: "checked, the document stands", with an
   * optional note. It names the User who did it and changes nothing on the
   * document.
   */
  acknowledge: procedure
    .input(z.object({ id: z.uuid(), note: z.string().trim().max(1000).default('') }))
    .mutation(({ ctx, input }) =>
      acknowledgeDiscrepancy(ctx.db, input.id, input.note, ctx.user, ctx.now()),
    ),
})
