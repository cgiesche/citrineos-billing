import { TRPCError } from '@trpc/server'
import { and, asc, eq, ilike, min, not, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { claimPeriod } from '../billing/authorization-entries.ts'
import {
  assignmentChangeRefusal,
  covers,
  type DayRange,
  dayOf,
  type InvoicedDay,
  labelOf,
} from '../billing/rules.ts'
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
import { settleDrafts } from '../invoicing/drafts.ts'
import { customersWithBothPriceKinds } from '../invoicing/price-kind-warnings.ts'
import { tariffResolution } from '../invoicing/tariffs.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import { address, day, id, line, name } from './inputs.ts'
import { procedure, refuse, router } from './trpc.ts'

/** The Billing Modes that can be chosen: only invoiced until receipt-only Assignments exist. */
const billingMode = z.enum(['invoiced'])

/**
 * The master data of a Customer (spec section 2.1), without document
 * language. What only a business has is dropped for a private person: the
 * contact person and the tax identifiers.
 */
const masterData = z
  .object({
    kind: z.enum(['private', 'business']),
    name,
    contactPerson: z.string().trim().max(200).default(''),
    ...address,
    /** At most one address; an empty text means none. */
    email: z
      .union([z.literal(''), z.email().max(200)])
      .nullish()
      .transform((email) => email || null),
    defaultBillingMode: billingMode.default('invoiced'),
    /** As the Jurisdiction declares them for a Customer; an empty value means none. */
    taxIdentifiers: z
      .array(
        z.object({
          scheme: z.string().max(50),
          value: z.string().trim().max(50),
        }),
      )
      .max(10)
      .default([]),
    /** The Customer Reference: free text, for either kind; empty for none. */
    customerReference: line.default(''),
  })
  .transform((data) => ({
    ...data,
    contactPerson: data.kind === 'business' ? data.contactPerson : '',
    taxIdentifiers: data.taxIdentifiers.filter(({ value }) => value !== ''),
  }))

/**
 * The master data with the tax identifiers the Jurisdiction declares for a
 * Customer of its kind. One it declares for another kind only is dropped; one
 * it does not declare at all is refused as malformed input.
 */
function declared<D extends z.infer<typeof masterData>>(data: D, jurisdiction: Jurisdiction): D {
  const schemes = jurisdiction.customerTaxIdentifiers
  if (data.taxIdentifiers.some(({ scheme }) => !schemes.some((each) => each.scheme === scheme)))
    throw new TRPCError({ code: 'BAD_REQUEST', message: '[unknown tax identifier]' })
  return {
    ...data,
    taxIdentifiers: data.taxIdentifiers.filter(({ scheme }) =>
      schemes.some((each) => each.scheme === scheme && each.customerKinds.includes(data.kind)),
    ),
  }
}

/**
 * The Transactions of an Assignment that are on an Invoice of its Customer,
 * each with its start day and whether the Invoice is issued.
 */
async function invoicedDays(
  db: Db,
  assignment: DayRange & { customerId: string; authorizationId: string },
  timeZone: string,
): Promise<InvoicedDay[]> {
  const lines = await db
    .select({ startedAt: transactions.startedAt, state: invoices.state })
    .from(invoiceLines)
    .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
    .innerJoin(transactions, eq(transactions.id, invoiceLines.transactionId))
    .where(
      and(
        eq(invoices.customerId, assignment.customerId),
        eq(transactions.authorizationId, assignment.authorizationId),
        // A cancellation released the lines of the Invoice: the Assignment is free to be corrected.
        not(invoiceLines.released),
      ),
    )
  return lines
    .map(({ startedAt, state }) => ({ day: dayOf(startedAt, timeZone), state }))
    .filter(({ day: startDay }) => covers(assignment, startDay))
}

/** A search text as a pattern that matches it anywhere, taken literally. */
const containing = (text: string) => `%${text.replace(/[\\%_]/g, (special) => `\\${special}`)}%`

export const customersRouter = router({
  /**
   * The Customers by Customer Number; with a search text, those whose name
   * or Customer Number contains it.
   */
  list: procedure
    .input(z.object({ search: z.string().trim().max(200).optional() }).optional())
    .query(({ ctx, input }) => {
      const pattern = input?.search ? containing(input.search) : undefined
      return ctx.db
        .select()
        .from(customers)
        .where(
          pattern
            ? or(
                ilike(customers.name, pattern),
                ilike(sql`${customers.customerNumber}::text`, pattern),
              )
            : undefined,
        )
        .orderBy(asc(customers.customerNumber))
    }),

  /** A Customer with its Assignments, from the earliest on. */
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
    const today = dayOf(ctx.now(), ctx.timeZone)
    const { priceKindOf } = await tariffResolution(ctx.db)
    return {
      ...customer,
      /**
       * Its current Assignments resolve to both Price Kinds: it gets two
       * Invoices per period, which the UI warns of (spec section 14.3).
       */
      bothPriceKinds: (await customersWithBothPriceKinds(ctx.db, ctx)).has(customer.id),
      assignments: await Promise.all(
        assigned.map(async ({ assignment, authorization, tariff }) => {
          const invoiced = await invoicedDays(ctx.db, assignment, ctx.timeZone)
          const issuedDays = invoiced.filter(({ state }) => state === 'issued').map((it) => it.day)
          return {
            id: assignment.id,
            /** The Price Kind of the Tariff that prices its Transactions as of now. */
            priceKind: priceKindOf(assignment),
            /** A net Tariff for a private Customer: allowed, and the UI warns of it. */
            netTariffForPrivateCustomer:
              customer.kind === 'private' && priceKindOf(assignment) === 'net',
            validFrom: assignment.validFrom,
            validTo: assignment.validTo,
            billingMode: assignment.billingMode,
            /** The Tariff it names; without one the default Tariff applies. */
            tariff: tariff && { id: tariff.id, name: tariff.name, archived: tariff.archived },
            /** Its last day has passed. */
            ended: assignment.validTo !== null && assignment.validTo < today,
            /** None of its Transactions is on an issued Invoice. */
            deletable: issuedDays.length === 0,
            /** The earliest day it can end on: that of its last Transaction on an issued Invoice. */
            lastIssuedDay: issuedDays.sort().at(-1) ?? null,
            authorization: {
              id: authorization.id,
              label: labelOf(authorization),
              tokenValue: authorization.tokenValue,
            },
          }
        }),
      ),
    }
  }),

  /** Creates a Customer; the database hands out the next Customer Number. */
  create: procedure.input(masterData).mutation(async ({ ctx, input }) => {
    const [customer] = await ctx.db
      .insert(customers)
      .values({ ...declared(input, ctx.jurisdiction), createdAt: ctx.now() })
      .returning()
    if (!customer) throw new Error('the Customer was not written')
    return customer
  }),

  /** Changes master data; the Customer Number is not among it. */
  update: procedure.input(id.and(masterData)).mutation(async ({ ctx, input }) => {
    const { id: customerId, ...data } = input
    const [customer] = await ctx.db
      .update(customers)
      .set(declared(data, ctx.jurisdiction))
      .where(eq(customers.id, customerId))
      .returning()
    return customer ?? refuse('notFound')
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
   * Assigns an Authorization to a Customer from a day on, which may lie in
   * the past: by default the day of the Authorization's first Transaction, or
   * today when it has none yet. The Billing Mode is that of the Customer
   * unless given, and stays for the life of the Assignment. A Label given
   * along becomes the Operator's own text for the Authorization. It may name
   * a Tariff; without one the default Tariff applies. Refused when
   * the period overlaps another Assignment or an Exemption of the
   * Authorization, which the refusal names.
   */
  create: procedure
    .input(
      z.object({
        customerId: z.uuid(),
        authorizationId: z.uuid(),
        validFrom: day.optional(),
        validTo: day.nullish(),
        billingMode: billingMode.optional(),
        tariffId: z.uuid().nullish(),
        label: z.string().trim().max(200).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [customer] = await ctx.db
        .select({ id: customers.id, defaultBillingMode: customers.defaultBillingMode })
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
      return ctx.db.transaction(async (tx) => {
        await claimPeriod(tx, input.authorizationId, { validFrom, validTo })
        const [assignment] = await tx
          .insert(assignments)
          .values({
            customerId: input.customerId,
            authorizationId: input.authorizationId,
            billingMode: input.billingMode ?? customer.defaultBillingMode,
            tariffId,
            validFrom,
            validTo,
          })
          .returning({ id: assignments.id })
        if (!assignment) throw new Error('the Assignment was not written')
        if (input.label !== undefined) {
          await tx
            .update(authorizations)
            .set({ operatorLabel: input.label === '' ? null : input.label })
            .where(eq(authorizations.id, input.authorizationId))
        }
        return assignment
      })
    }),

  /**
   * Names another Tariff on an Assignment, or none, so that the default
   * applies. Possible at any time: it changes the price of the Transactions
   * that are on no issued Invoice, and of no other. Where the Price Kind
   * changes with it, their lines move to the Draft of the other Price Kind.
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
      await ctx.db.transaction(async (tx) => {
        await tx.update(assignments).set({ tariffId }).where(eq(assignments.id, input.id))
        await settleDrafts(tx, ctx.timeZone)
      })
    }),

  /**
   * Gives an Assignment another period, for instance to end it; of an
   * Assignment only the period and the Tariff can be changed. The period must keep covering every
   * Transaction of it that is on an issued Invoice, so it ends no earlier than
   * the day of the last one: what is issued keeps its Customer. A Transaction
   * on a Draft that the period no longer covers leaves the Draft at once.
   */
  update: procedure
    .input(id.extend({ validFrom: day, validTo: day.nullish() }))
    .mutation(async ({ ctx, input }) => {
      const period = { validFrom: input.validFrom, validTo: input.validTo ?? null }
      if (period.validTo !== null && period.validTo < period.validFrom)
        return refuse('assignmentEndsBeforeItStarts')
      await ctx.db.transaction(async (tx) => {
        const [assignment] = await tx
          .select()
          .from(assignments)
          .where(eq(assignments.id, input.id))
          .for('update')
        if (!assignment) return refuse('notFound')
        const refusal = assignmentChangeRefusal(
          period,
          await invoicedDays(tx, assignment, ctx.timeZone),
        )
        if (refusal) return refuse(refusal)
        await claimPeriod(tx, assignment.authorizationId, period, assignment)
        await tx.update(assignments).set(period).where(eq(assignments.id, input.id))
        await settleDrafts(tx, ctx.timeZone)
      })
    }),

  /**
   * Deletes an Assignment, unless one of its Transactions is on an issued
   * Invoice: then it can only be ended. Its Transactions that are on a Draft
   * leave the Draft at once.
   */
  delete: procedure.input(id).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      const [assignment] = await tx
        .select()
        .from(assignments)
        .where(eq(assignments.id, input.id))
        .for('update')
      if (!assignment) return refuse('notFound')
      const refusal = assignmentChangeRefusal(
        'delete',
        await invoicedDays(tx, assignment, ctx.timeZone),
      )
      if (refusal) return refuse(refusal)
      await tx.delete(assignments).where(eq(assignments.id, input.id))
      await settleDrafts(tx, ctx.timeZone)
    })
  }),
})
