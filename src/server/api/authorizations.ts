import { eq, min } from 'drizzle-orm'
import { z } from 'zod'
import {
  type AuthorizationEntry,
  authorizationEntries,
  claimPeriod,
} from '../billing/authorization-entries.ts'
import { covers, dayOf, labelOf } from '../billing/rules.ts'
import type { Database } from '../db/client.ts'
import { authorizations, exemptions, transactions } from '../db/schema.ts'
import { reviewDiscrepancies } from '../discrepancies/discrepancies.ts'
import { settleDrafts } from '../invoicing/drafts.ts'
import { day, id } from './inputs.ts'
import { procedure, refuse, router } from './trpc.ts'

/** Authorizations as the screens show them: one, or all the sync has seen. */
async function authorizationViews(
  db: Database,
  clock: { timeZone: string; now: () => Date },
  authorizationId?: string,
) {
  const rows = await db
    .select({ authorization: authorizations, firstStart: min(transactions.startedAt) })
    .from(authorizations)
    .leftJoin(transactions, eq(transactions.authorizationId, authorizations.id))
    .where(authorizationId ? eq(authorizations.id, authorizationId) : undefined)
    .groupBy(authorizations.id)
  const entries = Map.groupBy(
    await authorizationEntries(db, authorizationId),
    (entry) => entry.authorizationId,
  )
  const today = dayOf(clock.now(), clock.timeZone)
  return rows.map(({ authorization, firstStart }) => {
    const own: AuthorizationEntry[] = entries.get(authorization.id) ?? []
    return {
      id: authorization.id,
      label: labelOf(authorization),
      /** The Operator's own text, where the Label is that text. */
      operatorLabel: authorization.operatorLabel,
      /** The name CitrineOS holds, also while the Operator's text replaces it. */
      citrineosName: authorization.citrineosName,
      tokenValue: authorization.tokenValue,
      tokenType: authorization.tokenType,
      status: authorization.status,
      /** The day of its first Transaction: the default start of an Assignment. */
      firstTransactionDay: firstStart ? dayOf(firstStart, clock.timeZone) : null,
      /** The Assignment or Exemption that covers today, if any. */
      current: own.find((entry) => covers(entry, today)) ?? null,
      /** Every Assignment and Exemption, from the earliest on. */
      entries: own,
    }
  })
}

const period = z.object({ validFrom: day, validTo: day.nullish() })

export const authorizationsRouter = router({
  /** Every Authorization the sync has seen, by Label. */
  list: procedure.query(async ({ ctx }) =>
    (await authorizationViews(ctx.db, ctx))
      .map(({ entries: _entries, ...authorization }) => authorization)
      .sort((a, b) => a.label.localeCompare(b.label, 'de')),
  ),

  /** An Authorization with all of its Assignments and Exemptions. */
  get: procedure.input(id).query(async ({ ctx, input }) => {
    const [authorization] = await authorizationViews(ctx.db, ctx, input.id)
    return authorization ?? refuse('notFound')
  }),

  /**
   * Sets the Operator's own text for the Label; an empty text clears it, and
   * the Label is the CitrineOS name again. Nothing else is recorded: no date,
   * no reason, no User.
   */
  setLabel: procedure
    .input(id.extend({ label: z.string().trim().max(200) }))
    .mutation(async ({ ctx, input }) => {
      const [authorization] = await ctx.db
        .update(authorizations)
        .set({ operatorLabel: input.label === '' ? null : input.label })
        .where(eq(authorizations.id, input.id))
        .returning({ id: authorizations.id })
      if (!authorization) refuse('notFound')
    }),
})

export const exemptionsRouter = router({
  /** Exempts an Authorization for a period of whole days, open-ended without an end. */
  create: procedure
    .input(period.extend({ authorizationId: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const { authorizationId, validFrom } = input
      const validTo = input.validTo ?? null
      if (validTo !== null && validTo < validFrom) refuse('periodEndsBeforeItStarts')
      return ctx.db.transaction(async (tx) => {
        await claimPeriod(tx, authorizationId, { validFrom, validTo })
        const [exemption] = await tx
          .insert(exemptions)
          .values({ authorizationId, validFrom, validTo })
          .returning({ id: exemptions.id })
        if (!exemption) throw new Error('the Exemption was not written')
        // A Transaction on a Draft whose start day it covers leaves the Draft.
        await settleDrafts(tx, ctx.timeZone)
        await reviewDiscrepancies(tx, { timeZone: ctx.timeZone, now: ctx.now() })
        return exemption
      })
    }),

  /** Changes the period of an Exemption, for instance to end it. */
  update: procedure.input(period.extend(id.shape)).mutation(async ({ ctx, input }) => {
    const { validFrom } = input
    const validTo = input.validTo ?? null
    if (validTo !== null && validTo < validFrom) refuse('periodEndsBeforeItStarts')
    await ctx.db.transaction(async (tx) => {
      const [exemption] = await tx.select().from(exemptions).where(eq(exemptions.id, input.id))
      if (!exemption) return refuse('notFound')
      await claimPeriod(tx, exemption.authorizationId, { validFrom, validTo }, exemption)
      await tx.update(exemptions).set({ validFrom, validTo }).where(eq(exemptions.id, input.id))
      await settleDrafts(tx, ctx.timeZone)
      await reviewDiscrepancies(tx, { timeZone: ctx.timeZone, now: ctx.now() })
    })
  }),

  delete: procedure.input(id).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      const deleted = await tx
        .delete(exemptions)
        .where(eq(exemptions.id, input.id))
        .returning({ id: exemptions.id })
      if (deleted.length === 0) refuse('notFound')
      await reviewDiscrepancies(tx, { timeZone: ctx.timeZone, now: ctx.now() })
    })
  }),
})
