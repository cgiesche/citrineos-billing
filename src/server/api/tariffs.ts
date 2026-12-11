import { and, asc, desc, eq, exists, sql } from 'drizzle-orm'
import { z } from 'zod'
import { priceKinds } from '../../shared/price-kind.ts'
import { dayOf, formatUnitPrice, parseUnitPrice, priceVersionFor } from '../billing/rules.ts'
import type { Db } from '../db/client.ts'
import { assignments, customers, invoiceLines, priceVersions, tariffs } from '../db/schema.ts'
import { settleDrafts } from '../invoicing/drafts.ts'
import { customersWithBothPriceKinds } from '../invoicing/price-kind-warnings.ts'
import { day, id, name } from './inputs.ts'
import { postgresErrorCode, procedure, refuse, router } from './trpc.ts'

/**
 * Tariffs and their Price Versions (spec section 2.5). A Tariff has gross or
 * net prices: its Price Kind, chosen when it is created and never changed
 * (ADR 0003), which is why nothing here sets it again. Only Issue names the Price Version of a line, so a Price
 * Version or a Tariff "was used by an issued document" exactly when a line
 * points to it.
 */

const versionColumns = {
  id: priceVersions.id,
  tariffId: priceVersions.tariffId,
  validFrom: priceVersions.validFrom,
  energyPrice: priceVersions.energyPrice,
  flatFeeCents: priceVersions.flatFeeCents,
}

/** The Price Versions that priced a line of an issued Invoice, out of those of a Tariff. */
async function usedPriceVersions(db: Db, tariffId: string): Promise<Set<string>> {
  const used = await db
    .select({ id: priceVersions.id })
    .from(priceVersions)
    .where(
      and(
        eq(priceVersions.tariffId, tariffId),
        exists(
          db
            .select({ one: sql`1` })
            .from(invoiceLines)
            .where(eq(invoiceLines.priceVersionId, priceVersions.id)),
        ),
      ),
    )
  return new Set(used.map((version) => version.id))
}

async function lockedTariff(db: Db, tariffId: string) {
  const [tariff] = await db.select().from(tariffs).where(eq(tariffs.id, tariffId)).for('update')
  return tariff ?? refuse('notFound')
}

export const tariffsRouter = router({
  /** Every Tariff, the default first, with the prices in force today. */
  list: procedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select()
      .from(tariffs)
      .orderBy(desc(tariffs.isDefault), asc(tariffs.archived), asc(tariffs.name))
    const versions = await ctx.db.select(versionColumns).from(priceVersions)
    const today = dayOf(ctx.now(), ctx.timeZone)
    return rows.map((tariff) => {
      const current = priceVersionFor(
        today,
        versions.filter((version) => version.tariffId === tariff.id),
      )
      return {
        ...tariff,
        /** The Price Version in force today; none while the Tariff has no price yet. */
        current: current
          ? {
              validFrom: current.validFrom,
              energyPrice: current.energyPrice,
              flatFeeCents: current.flatFeeCents,
            }
          : null,
      }
    })
  }),

  /** A Tariff with its Price Versions, the earliest first. */
  get: procedure.input(id).query(async ({ ctx, input }) => {
    const [tariff] = await ctx.db.select().from(tariffs).where(eq(tariffs.id, input.id))
    if (!tariff) return refuse('notFound')
    const versions = await ctx.db
      .select(versionColumns)
      .from(priceVersions)
      .where(eq(priceVersions.tariffId, tariff.id))
      .orderBy(asc(priceVersions.validFrom))
    const used = await usedPriceVersions(ctx.db, tariff.id)
    return {
      ...tariff,
      /** An issued Invoice used it: it can be archived, and no longer deleted. */
      onIssuedInvoice: used.size > 0,
      priceVersions: versions.map(({ tariffId: _tariffId, ...version }) => ({
        ...version,
        /** It priced a line of an issued Invoice and cannot be edited or deleted. */
        locked: used.has(version.id),
      })),
    }
  }),

  /**
   * Creates a Tariff with no Price Version yet. Its Price Kind is chosen here,
   * gross unless said, and stays for good.
   */
  create: procedure
    .input(z.object({ name, priceKind: z.enum(priceKinds).default('gross') }))
    .mutation(async ({ ctx, input }) => {
      const [tariff] = await ctx.db
        .insert(tariffs)
        .values({ name: input.name, priceKind: input.priceKind })
        .returning({ id: tariffs.id })
      if (!tariff) throw new Error('the Tariff was not written')
      return tariff
    }),

  /** Renaming is always possible: the name is printed nowhere. */
  rename: procedure.input(id.extend({ name })).mutation(async ({ ctx, input }) => {
    const renamed = await ctx.db
      .update(tariffs)
      .set({ name: input.name })
      .where(eq(tariffs.id, input.id))
      .returning({ id: tariffs.id })
    if (renamed.length === 0) refuse('notFound')
  }),

  /**
   * Makes a Tariff the default; the one that was the default stops being it.
   * Where the two differ in their Price Kind, the lines of the Assignments
   * that name no Tariff move to the Draft of the other Price Kind. The answer
   * names the Customers whose current Assignments resolve to both Price Kinds
   * through this change: each gets two Invoices per period, which the UI
   * warns of.
   */
  setDefault: procedure.input(id).mutation(async ({ ctx, input }) => {
    return ctx.db.transaction(async (tx) => {
      const unchanged = { customersWithBothPriceKinds: [] }
      // One change of the default at a time, in a fixed order of locks.
      await tx.select({ id: tariffs.id }).from(tariffs).orderBy(asc(tariffs.id)).for('update')
      const [tariff] = await tx.select().from(tariffs).where(eq(tariffs.id, input.id))
      if (!tariff) return refuse('notFound')
      if (tariff.archived) return refuse('tariffArchived')
      if (tariff.isDefault) return unchanged
      const before = await customersWithBothPriceKinds(tx, ctx)
      await tx.update(tariffs).set({ isDefault: false }).where(eq(tariffs.isDefault, true))
      await tx.update(tariffs).set({ isDefault: true }).where(eq(tariffs.id, input.id))
      await settleDrafts(tx, ctx.timeZone)
      const after = await customersWithBothPriceKinds(tx, ctx)
      const named = await tx
        .select({
          id: customers.id,
          name: customers.name,
          customerNumber: customers.customerNumber,
        })
        .from(customers)
        .orderBy(asc(customers.customerNumber))
      return {
        customersWithBothPriceKinds: named.filter(
          (customer) => after.has(customer.id) && !before.has(customer.id),
        ),
      }
    })
  }),

  /**
   * Archives a Tariff, which hides it from new Assignments, or brings it
   * back. The Assignments that name it keep it. The default is never archived.
   */
  setArchived: procedure
    .input(id.extend({ archived: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        const tariff = await lockedTariff(tx, input.id)
        if (tariff.isDefault && input.archived) return refuse('tariffIsDefault')
        await tx.update(tariffs).set({ archived: input.archived }).where(eq(tariffs.id, input.id))
      })
    }),

  /**
   * Deletes a Tariff with its Price Versions, while no issued Invoice used it
   * and no Assignment names it. The default is never deleted.
   */
  delete: procedure.input(id).mutation(async ({ ctx, input }) => {
    await ctx.db.transaction(async (tx) => {
      const tariff = await lockedTariff(tx, input.id)
      if (tariff.isDefault) return refuse('tariffIsDefault')
      if ((await usedPriceVersions(tx, tariff.id)).size > 0) return refuse('tariffOnIssuedInvoice')
      const naming = await tx
        .select({ id: assignments.id })
        .from(assignments)
        .where(eq(assignments.tariffId, tariff.id))
        .limit(1)
      if (naming.length > 0) return refuse('tariffOnAssignment')
      await tx.delete(priceVersions).where(eq(priceVersions.tariffId, tariff.id))
      await tx.delete(tariffs).where(eq(tariffs.id, tariff.id))
    })
  }),
})

/** An energy price per kWh, written with a decimal point and up to 4 decimals. */
const energyPrice = z
  .string()
  .trim()
  .transform((text, context) => {
    const price = parseUnitPrice(text)
    if (price !== undefined) return formatUnitPrice(price)
    context.addIssue({ code: 'custom', message: 'expected a price with up to 4 decimals' })
    return z.NEVER
  })

/** What a Price Version holds: a first day, an energy price and a flat fee in whole cents (0 for none). */
const prices = z.object({
  validFrom: day,
  energyPrice,
  flatFeeCents: z.number().int().min(0).max(10_000_000).default(0),
})

export const priceVersionsRouter = router({
  /** Adds a Price Version to a Tariff: the one named, otherwise the default Tariff. */
  create: procedure
    .input(prices.extend({ tariffId: z.uuid().optional() }))
    .mutation(async ({ ctx, input }) => {
      const [tariff] = await ctx.db
        .select({ id: tariffs.id })
        .from(tariffs)
        .where(input.tariffId ? eq(tariffs.id, input.tariffId) : eq(tariffs.isDefault, true))
      if (!tariff) return refuse('notFound')
      try {
        await ctx.db.insert(priceVersions).values({ ...input, tariffId: tariff.id })
      } catch (error) {
        if (postgresErrorCode(error) === '23505') return refuse('priceVersionExists')
        throw error
      }
    }),

  /** Changes a Price Version, unless a line of an issued Invoice was priced with it. */
  update: procedure.input(prices.extend(id.shape)).mutation(async ({ ctx, input }) => {
    const { id: versionId, ...data } = input
    try {
      await ctx.db.transaction(async (tx) => {
        // Waits for an Issue that is under way and may be pricing with it.
        const [version] = await tx
          .select({ id: priceVersions.id })
          .from(priceVersions)
          .where(eq(priceVersions.id, versionId))
          .for('update')
        if (!version) return refuse('notFound')
        const priced = await tx
          .select({ id: invoiceLines.id })
          .from(invoiceLines)
          .where(eq(invoiceLines.priceVersionId, versionId))
          .limit(1)
        if (priced.length > 0) return refuse('priceVersionOnIssuedInvoice')
        await tx.update(priceVersions).set(data).where(eq(priceVersions.id, versionId))
      })
    } catch (error) {
      if (postgresErrorCode(error) === '23505') return refuse('priceVersionExists')
      throw error
    }
  }),

  /** Deletes a Price Version, unless a line of an issued Invoice was priced with it. */
  delete: procedure.input(id).mutation(async ({ ctx, input }) => {
    try {
      await ctx.db.delete(priceVersions).where(eq(priceVersions.id, input.id))
    } catch (error) {
      if (postgresErrorCode(error) === '23503') return refuse('priceVersionOnIssuedInvoice')
      throw error
    }
  }),
})
