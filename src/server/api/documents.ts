import { z } from 'zod'
import { documentFilters } from '../../shared/documents.ts'
import { documentPage, overview } from '../documents/documents.ts'
import { day } from './inputs.ts'
import { paging, searchText } from './paging.ts'
import { procedure, router } from './trpc.ts'

export const documentsRouter = router({
  /**
   * One page of the issued Invoices, Cancellation Invoices and Charging
   * Receipts as one list, the latest issued first: those a filter names, those
   * of one Customer, on request with its Drafts, those whose number or
   * Customer matches a search, and those issued in a span of days.
   */
  list: procedure
    .input(
      z
        .object({
          ...paging,
          filter: z.enum(documentFilters).optional(),
          customerId: z.uuid().optional(),
          withDrafts: z.boolean().optional(),
          search: searchText,
          issuedFrom: day.optional(),
          issuedTo: day.optional(),
        })
        .default({ page: 1, size: 25 }),
    )
    .query(({ ctx, input }) => documentPage(ctx.db, ctx, input)),

  /** The counts behind the tiles of the Overview, and the documents issued most recently. */
  overview: procedure.query(({ ctx }) => overview(ctx.db, ctx)),
})
