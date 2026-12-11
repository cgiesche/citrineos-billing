import { and, asc, eq, min } from 'drizzle-orm'
import { z } from 'zod'
import { covers, dayOf, labelOf } from '../billing/rules.ts'
import type { Db } from '../db/client.ts'
import {
  assignments,
  authorizations,
  customers,
  invoiceLines,
  invoices,
  tariffs,
  transactions,
} from '../db/schema.ts'
import { address, day, id, name } from './inputs.ts'
import { procedure, refuse, router } from './trpc.ts'

const masterData = z.object({ kind: z.enum(['private', 'business']), name, ...address })

export const customersRouter = router({
  list: procedure.query(({ ctx }) =>
    ctx.db.select().from(customers).orderBy(asc(customers.customerNumber)),
  ),

  /** A Customer with its Assignments. */
  get: procedure.input(id).query(async ({ ctx, input }) => {
    const [customer] = await ctx.db.select().from(customers).where(eq(customers.id, input.id))
    if (!customer) return refuse('notFound')
    const assigned = await ctx.db
      .select({ assignment: assignments, authorization: authorizations, tariff: tariffs })
      .from(assignments)
      .innerJoin(authorizations, eq(authorizations.id, assignments.authorizationId))
      .leftJoin(tariffs, eq(tariffs.id, assignments.tariffId))
      .where(eq(assignments.customerId, input.id))
      .orderBy(asc(assignments.validFrom))
    return {
      ...customer,
      assignments: assigned.map(({ assignment, authorization, tariff }) => ({
        id: assignment.id,
        validFrom: assignment.validFrom,
        validTo: assignment.validTo,
        /** The Tariff it names; without one the default Tariff applies. */
        tariff: tariff && { id: tariff.id, name: tariff.name, archived: tariff.archived },
        authorization: {
          id: authorization.id,
          label: labelOf(authorization),
          tokenValue: authorization.tokenValue,
        },
      })),
    }
  }),

  /** Creates a Customer; the database hands out the next Customer Number. */
  create: procedure.input(masterData).mutation(async ({ ctx, input }) => {
    const [customer] = await ctx.db
      .insert(customers)
      .values({ ...input, createdAt: ctx.now() })
      .returning()
    if (!customer) throw new Error('the Customer was not written')
    return customer
  }),

  /** Changes master data; the Customer Number is not among it. */
  update: procedure.input(masterData.extend(id.shape)).mutation(async ({ ctx, input }) => {
    const { id: customerId, ...data } = input
    const [customer] = await ctx.db
      .update(customers)
      .set(data)
      .where(eq(customers.id, customerId))
      .returning()
    return customer ?? refuse('notFound')
  }),
})

export const authorizationsRouter = router({
  /** Every Authorization the sync has seen, by Label. */
  list: procedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({ authorization: authorizations, firstStart: min(transactions.startedAt) })
      .from(authorizations)
      .leftJoin(transactions, eq(transactions.authorizationId, authorizations.id))
      .groupBy(authorizations.id)
    return rows
      .map(({ authorization, firstStart }) => ({
        id: authorization.id,
        label: labelOf(authorization),
        tokenValue: authorization.tokenValue,
        tokenType: authorization.tokenType,
        status: authorization.status,
        /** The day of its first Transaction: the default start of an Assignment. */
        firstTransactionDay: firstStart ? dayOf(firstStart, ctx.timeZone) : null,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'de'))
  }),
})

/**
 * The Tariff an Assignment is about to name: it exists and is not archived,
 * since an archived Tariff is hidden from new Assignments.
 */
async function offeredTariff(db: Db, tariffId: string | null): Promise<string | null> {
  if (tariffId === null) return null
  const [tariff] = await db.select().from(tariffs).where(eq(tariffs.id, tariffId))
  if (!tariff) return refuse('notFound')
  if (tariff.archived) return refuse('tariffArchived')
  return tariff.id
}

export const assignmentsRouter = router({
  /**
   * Assigns an Authorization to a Customer as invoiced, from a day on:
   * by default the day of the Authorization's first Transaction, or today
   * when it has none yet. It may name a Tariff; without one the default
   * Tariff applies.
   */
  create: procedure
    .input(
      z.object({
        customerId: z.uuid(),
        authorizationId: z.uuid(),
        validFrom: day.optional(),
        validTo: day.nullish(),
        tariffId: z.uuid().nullish(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [customer] = await ctx.db
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, input.customerId))
      const [authorization] = await ctx.db
        .select({ id: authorizations.id, firstStart: min(transactions.startedAt) })
        .from(authorizations)
        .leftJoin(transactions, eq(transactions.authorizationId, authorizations.id))
        .where(eq(authorizations.id, input.authorizationId))
        .groupBy(authorizations.id)
      if (!customer || !authorization) return refuse('notFound')

      const validFrom =
        input.validFrom ?? dayOf(authorization.firstStart ?? ctx.now(), ctx.timeZone)
      const validTo = input.validTo ?? null
      if (validTo !== null && validTo < validFrom) return refuse('assignmentEndsBeforeItStarts')
      const tariffId = await offeredTariff(ctx.db, input.tariffId ?? null)
      const [assignment] = await ctx.db
        .insert(assignments)
        .values({
          customerId: input.customerId,
          authorizationId: input.authorizationId,
          billingMode: 'invoiced',
          tariffId,
          validFrom,
          validTo,
        })
        .returning({ id: assignments.id })
      if (!assignment) throw new Error('the Assignment was not written')
      return assignment
    }),

  /**
   * Names another Tariff on an Assignment, or none, so that the default
   * applies. Possible at any time: it changes the price of the Transactions
   * that are on no issued Invoice, and of no other.
   */
  setTariff: procedure
    .input(id.extend({ tariffId: z.uuid().nullable() }))
    .mutation(async ({ ctx, input }) => {
      const [assignment] = await ctx.db
        .select({ tariffId: assignments.tariffId })
        .from(assignments)
        .where(eq(assignments.id, input.id))
      if (!assignment) return refuse('notFound')
      // The Tariff it names already stays, archived or not.
      if (assignment.tariffId === input.tariffId) return
      const tariffId = await offeredTariff(ctx.db, input.tariffId)
      await ctx.db.update(assignments).set({ tariffId }).where(eq(assignments.id, input.id))
    }),

  /**
   * Deletes an Assignment, unless one of its Transactions is on an issued
   * Invoice. While one is on a Draft, the Draft has to go first: a Draft does
   * not yet lose a line by itself.
   */
  delete: procedure.input(id).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      const [assignment] = await tx
        .select()
        .from(assignments)
        .where(eq(assignments.id, input.id))
        .for('update')
      if (!assignment) return refuse('notFound')
      const invoiced = await tx
        .select({ startedAt: transactions.startedAt, state: invoices.state })
        .from(invoiceLines)
        .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
        .innerJoin(transactions, eq(transactions.id, invoiceLines.transactionId))
        .where(
          and(
            eq(invoices.customerId, assignment.customerId),
            eq(transactions.authorizationId, assignment.authorizationId),
          ),
        )
      const held = invoiced.filter(({ startedAt }) =>
        covers(assignment, dayOf(startedAt, ctx.timeZone)),
      )
      if (held.some(({ state }) => state === 'issued')) return refuse('assignmentOnIssuedInvoice')
      if (held.length > 0) return refuse('assignmentOnDraft')
      await tx.delete(assignments).where(eq(assignments.id, input.id))
    })
  }),
})
