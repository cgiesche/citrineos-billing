import { TRPCError } from '@trpc/server'
import { and, asc, eq, ilike, isNotNull, isNull, min, not, or, type SQL, sql } from 'drizzle-orm'
import { z } from 'zod'
import { billingModes } from '../../shared/billing-mode.ts'
import { coreCostBasisMethods } from '../../shared/cost-basis.ts'
import { customerKinds } from '../../shared/customer-kind.ts'
import { languages } from '../../shared/i18n/index.ts'
import { claimPeriod } from '../billing/authorization-entries.ts'
import {
  type CostBasis,
  isOfferedMethod,
  methodChangeBlockedBy,
  methodOn,
  startsMethodValidity,
} from '../billing/cost-basis.ts'
import { costBasisResolution } from '../billing/cost-basis-resolution.ts'
import {
  assignmentChangeRefusal,
  covers,
  type DayRange,
  dayOf,
  formatUnitPrice,
  type InvoicedDay,
  labelOf,
  parseUnitPrice,
} from '../billing/rules.ts'
import type { Db } from '../db/client.ts'
import {
  assignments,
  authorizations,
  chargingReceiptLines,
  chargingReceipts,
  costBasisChanges,
  customers,
  householdPrices,
  invoiceLines,
  invoices,
  tariffs,
  transactions,
} from '../db/schema.ts'
import { reviewDiscrepancies } from '../discrepancies/discrepancies.ts'
import { customerKeyFigures } from '../documents/documents.ts'
import type { Instance } from '../instance.ts'
import { settleDrafts } from '../invoicing/drafts.ts'
import { invoicing } from '../invoicing/invoices.ts'
import { customersWithBothPriceKinds } from '../invoicing/price-kind-warnings.ts'
import { tariffResolution } from '../invoicing/tariffs.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import { chargingReceiptsOf } from '../receipts/charging-receipts.ts'
import {
  customerRemovalProcedures,
  refuseArchivedCustomer,
  removalView,
} from './customer-removal.ts'
import { address, day, id, line, name } from './inputs.ts'
import { procedure, refuse, router } from './trpc.ts'

const billingMode = z.enum(billingModes)

/** A Cost Basis method by its code; which ones the instance offers is checked against the Jurisdiction. */
const costBasisMethod = z.string().max(50)

/** A price per kWh, written with a decimal point and up to 4 decimals. */
const pricePerKwh = z.string().transform((text, issue) => {
  const price = parseUnitPrice(text)
  if (price === undefined) {
    issue.addIssue({ code: 'custom', message: 'expected a price with up to 4 decimals' })
    return z.NEVER
  }
  return price
})

/** What only a receipt-only Assignment has beside its Cost Basis: free text, all of it optional here. */
const receiptDetails = {
  vehicleReference: line,
  employerName: line,
  /** Several lines. */
  employerAddress: z.string().trim().max(500),
}

/** A Charging Receipt is addressed to the employer, so an address alone is not enough (ADR 0012). */
function refuseUnnamedEmployer(details: { employerName: string; employerAddress: string }) {
  if (details.employerAddress && !details.employerName) refuse('employerNameMissing')
}

/**
 * The master data of a Customer (spec section 2.1). What only a business has
 * is dropped for a private person: the contact person and the tax identifiers.
 */
const masterData = z
  .object({
    kind: z.enum(customerKinds),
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
    /** The document language; a Customer keeps the one it has where none is named. */
    documentLanguage: z.enum(languages).optional(),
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
 * The Transactions of an Assignment that are on an Invoice of its Customer or
 * on a Charging Receipt of the Assignment, each with its start day and
 * whether the document is issued.
 */
async function invoicedDays(
  db: Db,
  assignment: DayRange & { id: string; customerId: string; authorizationId: string },
  timeZone: string,
): Promise<InvoicedDay[]> {
  const receiptLines = await db
    .select({ startedAt: transactions.startedAt, state: chargingReceipts.state })
    .from(chargingReceiptLines)
    .innerJoin(chargingReceipts, eq(chargingReceipts.id, chargingReceiptLines.chargingReceiptId))
    .innerJoin(transactions, eq(transactions.id, chargingReceiptLines.transactionId))
    .where(
      and(eq(chargingReceipts.assignmentId, assignment.id), not(chargingReceiptLines.released)),
    )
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
  return [...lines, ...receiptLines]
    .map(({ startedAt, state }) => ({ day: dayOf(startedAt, timeZone), state }))
    .filter(({ day: startDay }) => covers(assignment, startDay))
}

/**
 * The Cost Basis of a receipt-only Assignment as the Customer detail page
 * shows it: the methods by the day their validity starts, the household
 * supplier prices, and what holds today (on its first day, while the
 * Assignment has not begun). An invoiced Assignment has none.
 */
function costBasisView(
  assignment: typeof assignments.$inferSelect,
  costBases: Awaited<ReturnType<typeof costBasisResolution>>,
  today: string,
) {
  const costBasis = costBases.costBasisOf(assignment)
  if (!costBasis) return null
  const shownFor = today < assignment.validFrom ? assignment.validFrom : today
  const valuation = costBases.valuationOn(costBasis, shownFor)
  return {
    methods: [
      { validFrom: assignment.validFrom, method: costBasis.method, fromStart: true },
      ...costBasis.changes
        .map(({ validFrom, method }) => ({ validFrom, method, fromStart: false }))
        .sort((a, b) => a.validFrom.localeCompare(b.validFrom)),
    ].map((entry) => ({
      ...entry,
      /**
       * Its validity has begun: changing its method now is a change within
       * a year, which the UI warns about (spec section 14.3).
       */
      begun: entry.validFrom <= today,
    })),
    householdPrices: costBasis.householdPrices
      .map(({ validFrom, priceE4 }) => ({ validFrom, price: formatUnitPrice(priceE4) }))
      .sort((a, b) => a.validFrom.localeCompare(b.validFrom)),
    current: {
      method: methodOn(costBasis, shownFor),
      /** Per kWh; absent with quantity only, and while the method has no value. */
      price:
        valuation && valuation.unitPriceE4 !== null ? formatUnitPrice(valuation.unitPriceE4) : null,
      /** Without a value its Transactions are not priceable. */
      valued: valuation !== undefined,
    },
  }
}

/** Assignments as their Customer's page and their own page show them, from the earliest on. */
async function assignmentViews(
  db: Db,
  { timeZone, now, jurisdiction }: Pick<Instance, 'timeZone' | 'now' | 'jurisdiction'>,
  where: SQL,
) {
  const rows = await db
    .select({
      assignment: assignments,
      authorization: authorizations,
      tariff: tariffs,
      customerKind: customers.kind,
    })
    .from(assignments)
    .innerJoin(authorizations, eq(authorizations.id, assignments.authorizationId))
    .innerJoin(customers, eq(customers.id, assignments.customerId))
    .leftJoin(tariffs, eq(tariffs.id, assignments.tariffId))
    .where(where)
    .orderBy(asc(assignments.validFrom), asc(assignments.id))
  const today = dayOf(now(), timeZone)
  const { priceKindOf } = await tariffResolution(db)
  const costBases = await costBasisResolution(db, jurisdiction)
  return Promise.all(
    rows.map(async ({ assignment, authorization, tariff, customerKind }) => {
      const invoiced = await invoicedDays(db, assignment, timeZone)
      const issuedDays = invoiced.filter(({ state }) => state === 'issued').map((it) => it.day)
      return {
        id: assignment.id,
        /** The Price Kind of the Tariff that prices its Transactions as of now. */
        priceKind: priceKindOf(assignment),
        /** A net Tariff for a private Customer: allowed, and the UI warns of it. */
        netTariffForPrivateCustomer:
          customerKind === 'private' &&
          // A receipt-only Assignment is priced by no Tariff.
          assignment.billingMode === 'invoiced' &&
          priceKindOf(assignment) === 'net',
        validFrom: assignment.validFrom,
        validTo: assignment.validTo,
        billingMode: assignment.billingMode,
        /** The Tariff it names; without one the default Tariff applies. */
        tariff: tariff && { id: tariff.id, name: tariff.name, archived: tariff.archived },
        /** Its last day has passed. */
        ended: assignment.validTo !== null && assignment.validTo < today,
        /** None of its Transactions is on an issued Invoice, and no issued Charging Receipt is kept with it. */
        deletable: issuedDays.length === 0 && !(await hasIssuedChargingReceipt(db, assignment.id)),
        /** The earliest day it can end on: that of its last Transaction on an issued Invoice. */
        lastIssuedDay: issuedDays.sort().at(-1) ?? null,
        vehicleReference: assignment.vehicleReference,
        employerName: assignment.employerName,
        employerAddress: assignment.employerAddress,
        /** Of a receipt-only Assignment: how its Transactions are valued. */
        costBasis: costBasisView(assignment, costBases, today),
        authorization: {
          id: authorization.id,
          label: labelOf(authorization),
          tokenValue: authorization.tokenValue,
        },
      }
    }),
  )
}

/** An issued Charging Receipt stays stored with its Assignment, a withdrawn one too. */
async function hasIssuedChargingReceipt(db: Db, assignmentId: string): Promise<boolean> {
  const issued = await db
    .select({ id: chargingReceipts.id })
    .from(chargingReceipts)
    .where(
      and(eq(chargingReceipts.assignmentId, assignmentId), eq(chargingReceipts.state, 'issued')),
    )
    .limit(1)
  return issued.length > 0
}

/** A search text as a pattern that matches it anywhere, taken literally. */
const containing = (text: string) => `%${text.replace(/[\\%_]/g, (special) => `\\${special}`)}%`

export const customersRouter = router({
  /**
   * The Customers by Customer Number; with a search text, those whose name
   * or Customer Number contains it. An Archived Customer is hidden from it:
   * asked for the archived ones, it holds those and no others.
   */
  list: procedure
    .input(
      z
        .object({
          search: z.string().trim().max(200).optional(),
          archived: z.boolean().optional(),
        })
        .optional(),
    )
    .query(({ ctx, input }) => {
      const pattern = input?.search ? containing(input.search) : undefined
      return ctx.db
        .select()
        .from(customers)
        .where(
          and(
            input?.archived ? isNotNull(customers.archivedAt) : isNull(customers.archivedAt),
            pattern
              ? or(
                  ilike(customers.name, pattern),
                  ilike(sql`${customers.customerNumber}::text`, pattern),
                )
              : undefined,
          ),
        )
        .orderBy(asc(customers.customerNumber))
    }),

  /** A Customer with its Assignments, from the earliest on. */
  get: procedure.input(id).query(async ({ ctx, input }) => {
    const [customer] = await ctx.db.select().from(customers).where(eq(customers.id, input.id))
    if (!customer) return refuse('notFound')
    const assigned = await assignmentViews(ctx.db, ctx, eq(assignments.customerId, input.id))
    const today = dayOf(ctx.now(), ctx.timeZone)
    return {
      ...customer,
      keyFigures: {
        currentAssignments: assigned.filter((assignment) => covers(assignment, today)).length,
        ...(await customerKeyFigures(
          { invoicing: invoicing(ctx.db, ctx), chargingReceipts: chargingReceiptsOf(ctx.db, ctx) },
          customer.id,
        )),
      },
      /** Whether it is deleted or archived, and what an archiving waits for (spec section 12.1). */
      removal: await removalView(ctx.db, ctx, customer.id),
      /**
       * Its current Assignments resolve to both Price Kinds: it gets two
       * Invoices per period, which the UI warns of (spec section 14.3).
       */
      bothPriceKinds: (await customersWithBothPriceKinds(ctx.db, ctx)).has(customer.id),
      assignments: assigned,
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

  ...customerRemovalProcedures,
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

/**
 * A receipt-only Assignment, held for the change that follows. Its Cost
 * Basis, vehicle and employer are those of no other kind of Assignment.
 */
async function receiptOnlyAssignment(db: Db, assignmentId: string) {
  const [assignment] = await db
    .select()
    .from(assignments)
    .where(eq(assignments.id, assignmentId))
    .for('update')
  if (!assignment) return refuse('notFound')
  if (assignment.billingMode !== 'receiptOnly') return refuse('assignmentNotReceiptOnly')
  return assignment
}

/**
 * Refuses a change of the Cost Basis methods of a receipt-only Assignment
 * that gives another method to a year for which a Charging Receipt is issued
 * and not withdrawn (spec section 2.6). The Assignment is held: no Charging
 * Receipt of it is issued or withdrawn meanwhile.
 */
async function refuseBlockedMethodChange(
  db: Db,
  jurisdiction: Jurisdiction,
  assignment: { id: string; costBasisMethod: string | null },
  change: (before: CostBasis) => CostBasis,
) {
  const before = (await costBasisResolution(db, jurisdiction)).costBasisOf(assignment)
  if (!before) return
  const issued = await db
    .select({
      periodFrom: chargingReceipts.periodFrom,
      periodTo: chargingReceipts.periodTo,
      withdrawnAt: chargingReceipts.withdrawnAt,
    })
    .from(chargingReceipts)
    .where(
      and(eq(chargingReceipts.assignmentId, assignment.id), eq(chargingReceipts.state, 'issued')),
    )
  const blockedBy = methodChangeBlockedBy(
    before,
    change(before),
    issued.map(({ periodFrom, periodTo, withdrawnAt }) => ({
      period: { from: periodFrom, to: periodTo },
      withdrawn: withdrawnAt !== null,
    })),
  )
  if (blockedBy) refuse('costBasisMethodBlocked')
}

export const assignmentsRouter = router({
  /** An Assignment with what its page says of its Customer. */
  get: procedure.input(id).query(async ({ ctx, input }) => {
    const [assignment] = await assignmentViews(ctx.db, ctx, eq(assignments.id, input.id))
    const [customer] = await ctx.db
      .select({ id: customers.id, name: customers.name, archivedAt: customers.archivedAt })
      .from(customers)
      .innerJoin(assignments, eq(assignments.customerId, customers.id))
      .where(eq(assignments.id, input.id))
    if (!assignment || !customer) return refuse('notFound')
    return {
      ...assignment,
      customer: {
        ...customer,
        bothPriceKinds: (await customersWithBothPriceKinds(ctx.db, ctx)).has(customer.id),
      },
    }
  }),

  /**
   * The Cost Basis methods the instance offers: the two of the core, which
   * the UI names itself, and the statutory ones of the Jurisdiction with
   * their names.
   */
  costBasisMethods: procedure.query(({ ctx }) => [
    ...coreCostBasisMethods.map((code) => ({ code, name: null })),
    ...ctx.jurisdiction.statutoryCostBases.map(({ code, name }) => ({ code, name })),
  ]),

  /**
   * Assigns an Authorization to a Customer from a day on, which may lie in
   * the past: by default the day of the Authorization's first Transaction, or
   * today when it has none yet. The Billing Mode is that of the Customer
   * unless given, and stays for the life of the Assignment. A Label given
   * along becomes the Operator's own text for the Authorization. It may name
   * a Tariff; without one the default Tariff applies. A receipt-only
   * Assignment names no Tariff and carries a Cost Basis instead, with a first
   * household supplier price valid from its start where one is given, a
   * vehicle reference and an employer. Refused when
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
        costBasis: z
          .object({ method: costBasisMethod, householdPrice: pricePerKwh.optional() })
          .optional(),
        vehicleReference: receiptDetails.vehicleReference.default(''),
        employerName: receiptDetails.employerName.default(''),
        employerAddress: receiptDetails.employerAddress.default(''),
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
      const mode = input.billingMode ?? customer.defaultBillingMode
      const { costBasis, vehicleReference, employerName, employerAddress } = input
      if (mode === 'receiptOnly') {
        if (input.tariffId) return refuse('receiptOnlyHasNoTariff')
        if (!costBasis) return refuse('costBasisMissing')
        if (!isOfferedMethod(costBasis.method, ctx.jurisdiction.statutoryCostBases))
          return refuse('costBasisMethodUnknown')
      } else if (costBasis || vehicleReference || employerName || employerAddress) {
        return refuse('assignmentNotReceiptOnly')
      }
      refuseUnnamedEmployer(input)
      const tariffId = await offeredTariff(ctx.db, input.tariffId ?? null)
      return ctx.db.transaction(async (tx) => {
        await refuseArchivedCustomer(tx, input.customerId)
        await claimPeriod(tx, input.authorizationId, { validFrom, validTo })
        const [assignment] = await tx
          .insert(assignments)
          .values({
            customerId: input.customerId,
            authorizationId: input.authorizationId,
            billingMode: mode,
            tariffId,
            validFrom,
            validTo,
            costBasisMethod: costBasis?.method ?? null,
            vehicleReference,
            employerName,
            employerAddress,
          })
          .returning({ id: assignments.id })
        if (!assignment) throw new Error('the Assignment was not written')
        if (costBasis?.householdPrice !== undefined) {
          await tx
            .insert(householdPrices)
            .values({ assignmentId: assignment.id, validFrom, price: costBasis.householdPrice })
        }
        if (input.label !== undefined) {
          await tx
            .update(authorizations)
            .set({ operatorLabel: input.label === '' ? null : input.label })
            .where(eq(authorizations.id, input.authorizationId))
        }
        await reviewDiscrepancies(tx, { timeZone: ctx.timeZone, now: ctx.now() })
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
        .select({ tariffId: assignments.tariffId, billingMode: assignments.billingMode })
        .from(assignments)
        .where(eq(assignments.id, input.id))
      if (!assignment) return refuse('notFound')
      if (assignment.billingMode === 'receiptOnly') {
        return input.tariffId === null ? undefined : refuse('receiptOnlyHasNoTariff')
      }
      // The Tariff it names already stays, archived or not.
      if (assignment.tariffId === input.tariffId) return
      const tariffId = await offeredTariff(ctx.db, input.tariffId)
      await ctx.db.transaction(async (tx) => {
        await tx.update(assignments).set({ tariffId }).where(eq(assignments.id, input.id))
        await settleDrafts(tx, ctx.timeZone)
      })
    }),

  /**
   * Sets the Cost Basis method of a receipt-only Assignment from a day on:
   * from its start (no day, or its first day), or from the first day after a
   * boundary the Jurisdiction sets (Germany: a 1 January). A method already
   * set for that day is replaced. A change within a year is warned about by
   * the UI, and refused once a Charging Receipt for that year is issued,
   * until every Charging Receipt of the year is withdrawn.
   */
  setCostBasisMethod: procedure
    .input(id.extend({ validFrom: day.nullable(), method: costBasisMethod }))
    .mutation(async ({ ctx, input }) => {
      if (!isOfferedMethod(input.method, ctx.jurisdiction.statutoryCostBases))
        return refuse('costBasisMethodUnknown')
      await ctx.db.transaction(async (tx) => {
        const assignment = await receiptOnlyAssignment(tx, input.id)
        const validFrom = input.validFrom ?? assignment.validFrom
        if (
          !startsMethodValidity(
            validFrom,
            assignment.validFrom,
            ctx.jurisdiction.chargingReceipt.lastDayOfReceiptPeriod,
          )
        )
          return refuse('costBasisMethodStart')
        await refuseBlockedMethodChange(tx, ctx.jurisdiction, assignment, (before) =>
          validFrom === assignment.validFrom
            ? { ...before, method: input.method }
            : {
                ...before,
                changes: [
                  ...before.changes.filter((each) => each.validFrom !== validFrom),
                  { validFrom, method: input.method },
                ],
              },
        )
        if (validFrom === assignment.validFrom) {
          await tx
            .update(assignments)
            .set({ costBasisMethod: input.method })
            .where(eq(assignments.id, input.id))
          return
        }
        await tx
          .insert(costBasisChanges)
          .values({ assignmentId: input.id, validFrom, method: input.method })
          .onConflictDoUpdate({
            target: [costBasisChanges.assignmentId, costBasisChanges.validFrom],
            set: { method: input.method },
          })
      })
    }),

  /**
   * Takes back a change of the Cost Basis method: the method before it holds
   * on. Refused like any change of the method of a year for which a Charging
   * Receipt is issued.
   */
  removeCostBasisChange: procedure
    .input(id.extend({ validFrom: day }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        const assignment = await receiptOnlyAssignment(tx, input.id)
        await refuseBlockedMethodChange(tx, ctx.jurisdiction, assignment, (before) => ({
          ...before,
          changes: before.changes.filter((each) => each.validFrom !== input.validFrom),
        }))
        const removed = await tx
          .delete(costBasisChanges)
          .where(
            and(
              eq(costBasisChanges.assignmentId, input.id),
              eq(costBasisChanges.validFrom, input.validFrom),
            ),
          )
          .returning({ id: costBasisChanges.id })
        if (removed.length === 0) return refuse('notFound')
      })
    }),

  /**
   * Enters the household supplier's price per kWh from a day on, or changes
   * the one entered for that day. Always possible, whatever the method is.
   */
  setHouseholdPrice: procedure
    .input(id.extend({ validFrom: day, price: pricePerKwh }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        await receiptOnlyAssignment(tx, input.id)
        await tx
          .insert(householdPrices)
          .values({ assignmentId: input.id, validFrom: input.validFrom, price: input.price })
          .onConflictDoUpdate({
            target: [householdPrices.assignmentId, householdPrices.validFrom],
            set: { price: input.price },
          })
        // A price that covers the start day of a line on an issued Charging Receipt raises a Discrepancy.
        await reviewDiscrepancies(tx, { timeZone: ctx.timeZone, now: ctx.now() })
      })
    }),

  removeHouseholdPrice: procedure
    .input(id.extend({ validFrom: day }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        const removed = await tx
          .delete(householdPrices)
          .where(
            and(
              eq(householdPrices.assignmentId, input.id),
              eq(householdPrices.validFrom, input.validFrom),
            ),
          )
          .returning({ id: householdPrices.id })
        if (removed.length === 0) return refuse('notFound')
        await reviewDiscrepancies(tx, { timeZone: ctx.timeZone, now: ctx.now() })
      })
    }),

  /** Changes the vehicle reference and the employer of a receipt-only Assignment. */
  setReceiptDetails: procedure.input(id.extend(receiptDetails)).mutation(async ({ ctx, input }) => {
    const { id: assignmentId, ...details } = input
    refuseUnnamedEmployer(details)
    await ctx.db.transaction(async (tx) => {
      await receiptOnlyAssignment(tx, assignmentId)
      await tx.update(assignments).set(details).where(eq(assignments.id, assignmentId))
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
        // The Assignments of an Archived Customer have ended, and stay ended.
        await refuseArchivedCustomer(tx, assignment.customerId)
        const refusal = assignmentChangeRefusal(
          period,
          await invoicedDays(tx, assignment, ctx.timeZone),
        )
        if (refusal) return refuse(refusal)
        await claimPeriod(tx, assignment.authorizationId, period, assignment)
        await tx.update(assignments).set(period).where(eq(assignments.id, input.id))
        await settleDrafts(tx, ctx.timeZone)
        await reviewDiscrepancies(tx, { timeZone: ctx.timeZone, now: ctx.now() })
      })
    }),

  /**
   * Deletes an Assignment, unless one of its Transactions is on an issued
   * Invoice or it has an issued Charging Receipt, a withdrawn one included,
   * which stays stored with its Assignment: then it can only be ended. Its
   * Transactions that are on a Draft leave the Draft at once.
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
      if (await hasIssuedChargingReceipt(tx, input.id)) return refuse('assignmentOnIssuedInvoice')
      // Its Charging Receipt Drafts lose every line with it, and so are deleted.
      await tx
        .delete(chargingReceipts)
        .where(
          and(eq(chargingReceipts.assignmentId, input.id), eq(chargingReceipts.state, 'draft')),
        )
      await tx.delete(assignments).where(eq(assignments.id, input.id))
      await settleDrafts(tx, ctx.timeZone)
      await reviewDiscrepancies(tx, { timeZone: ctx.timeZone, now: ctx.now() })
    })
  }),
})
