import { z } from 'zod'
import { documentFilters } from '../../shared/documents.ts'
import { documentList, overview } from '../documents/documents.ts'
import { invoicing } from '../invoicing/invoices.ts'
import { chargingReceiptsOf } from '../receipts/charging-receipts.ts'
import { procedure, router } from './trpc.ts'

const service = procedure.use(({ ctx, next }) =>
  next({
    ctx: { invoicing: invoicing(ctx.db, ctx), chargingReceipts: chargingReceiptsOf(ctx.db, ctx) },
  }),
)

export const documentsRouter = router({
  /**
   * The issued Invoices, Cancellation Invoices and Charging Receipts as one
   * list, the latest issued first; optionally only those a filter names, and
   * only those of one Customer.
   */
  list: service
    .input(
      z
        .object({
          filter: z.enum(documentFilters).optional(),
          customerId: z.uuid().optional(),
        })
        .optional(),
    )
    .query(({ ctx, input }) => documentList(ctx, input)),

  /** The counts behind the tiles of the Overview, and the documents issued most recently. */
  overview: service.query(({ ctx }) => overview(ctx.db, ctx, ctx)),
})
