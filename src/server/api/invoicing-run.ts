import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import type { Refusal } from '../../shared/refusals.ts'
import { invoicing } from '../invoicing/invoices.ts'
import { preCheck } from '../invoicing/pre-check.ts'
import { chargingReceiptsOf } from '../receipts/charging-receipts.ts'
import { logSyncOutcome } from '../sync/poll.ts'
import { day } from './inputs.ts'
import { postgresErrorCode, procedure, refuse, router } from './trpc.ts'

type DraftKind = 'invoice' | 'chargingReceipt'
const noTransactions: Refusal = 'noTransactionsForDraft'

const service = procedure.use(({ ctx, next }) =>
  next({
    ctx: { invoicing: invoicing(ctx.db, ctx), chargingReceipts: chargingReceiptsOf(ctx.db, ctx) },
  }),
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
    .query(({ ctx, input }) =>
      preCheck(ctx.db, ctx.invoicing, ctx.chargingReceipts, input.period, ctx),
    ),

  /**
   * One Invoice Draft per Customer with Uninvoiced Transactions in the
   * period, and one Charging Receipt Draft per receipt-only Assignment with
   * Unreceipted Transactions.
   */
  createDrafts: service.input(z.object({ period })).mutation(async ({ ctx, input }) => {
    const invoices = await ctx.invoicing.createDrafts(input.period)
    const receipts = await ctx.chargingReceipts.createDraftsForPeriod(input.period)
    return { created: invoices.created + receipts.created }
  }),

  /**
   * The Drafts of one Customer for a free period (spec section 7, variants):
   * the Invoice Drafts of its Uninvoiced Transactions and one Charging Receipt
   * Draft per receipt-only Assignment with Unreceipted Transactions, the
   * Invoice Drafts first. Refuses when there is nothing for either, since a
   * Draft never exists without lines.
   */
  createDraftsForCustomer: service
    .input(z.object({ customerId: z.uuid(), period }))
    .mutation(async ({ ctx, input }) => {
      const drafts: { kind: DraftKind; id: string }[] = []
      try {
        const invoices = await ctx.invoicing.createDraftsFor(input.customerId, input.period)
        drafts.push(...invoices.map(({ id }) => ({ kind: 'invoice' as const, id })))
      } catch (error) {
        // Nothing to invoice, or another Draft took the Transactions in the same moment.
        const nothing =
          (error instanceof TRPCError && error.message === noTransactions) ||
          postgresErrorCode(error) === '23505'
        if (!nothing) throw error
      }
      const receipts = await ctx.chargingReceipts.createDraftsForPeriod(
        input.period,
        input.customerId,
      )
      drafts.push(...receipts.ids.map((id) => ({ kind: 'chargingReceipt' as const, id })))
      if (drafts.length === 0) return refuse(noTransactions)
      return { drafts }
    }),

  /**
   * The one review list: the Drafts of both document types, in the order of
   * the Customer Numbers, which is the order "Issue all" goes through each
   * type in (spec section 7.2).
   */
  drafts: service.query(async ({ ctx }) => {
    const invoices = (await ctx.invoicing.list())
      .filter((invoice) => invoice.state === 'draft')
      .map((draft) => ({
        kind: 'invoice' as const,
        id: draft.id,
        customerId: draft.customerId,
        customerName: draft.customerName,
        customerNumber: draft.customerNumber,
        period: draft.period,
        /** Gross on an Invoice Draft; absent on a Charging Receipt Draft with quantity only. */
        totalCents: draft.totalGrossCents as number | null,
        priceKind: draft.priceKind,
        /** Of a Charging Receipt Draft: the vehicle of its Assignment. */
        vehicleReference: null as string | null,
        issueBlocked: draft.issueBlocked,
        blockedLine: draft.blockedLine,
      }))
    const receipts = (await ctx.chargingReceipts.list())
      .filter((receipt) => receipt.state === 'draft')
      .map((draft) => ({
        kind: 'chargingReceipt' as const,
        id: draft.id,
        customerId: draft.customerId,
        customerName: draft.customerName,
        customerNumber: draft.customerNumber,
        period: draft.period,
        totalCents: draft.totalCents,
        priceKind: null,
        vehicleReference: draft.vehicleReference as string | null,
        issueBlocked: draft.issueBlocked,
        blockedLine: draft.blockedLine,
      }))
    return [...invoices, ...receipts].sort(
      (a, b) =>
        a.customerNumber - b.customerNumber ||
        // An Invoice Draft before a Charging Receipt Draft.
        b.kind.localeCompare(a.kind) ||
        a.period.from.localeCompare(b.period.from) ||
        a.id.localeCompare(b.id),
    )
  }),

  /**
   * Issues every Draft of either document type without missing data, the
   * Invoices first; each Issue names the User who did it.
   */
  issueAll: service.mutation(async ({ ctx }) => {
    const invoices = await ctx.invoicing.issueAll(ctx.user)
    const receipts = await ctx.chargingReceipts.issueAll(ctx.user)
    return {
      issued: [...invoices.issued, ...receipts.issued],
      skipped: [...invoices.skipped, ...receipts.skipped],
    }
  }),
})
