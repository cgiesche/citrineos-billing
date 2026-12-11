import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { formatUnitPrice, parseUnitPrice } from '../billing/rules.ts'
import type { Database } from '../db/client.ts'
import { priceVersions, tariffs } from '../db/schema.ts'
import { day, id } from './inputs.ts'
import { postgresErrorCode, procedure, refuse, router } from './trpc.ts'

async function defaultTariff(db: Database) {
  const [tariff] = await db.select().from(tariffs).where(eq(tariffs.isDefault, true))
  if (!tariff) throw new Error('there is no default Tariff')
  return tariff
}

export const tariffsRouter = router({
  /** The default Tariff with its Price Versions, the earliest first. */
  default: procedure.query(async ({ ctx }) => {
    const tariff = await defaultTariff(ctx.db)
    const versions = await ctx.db
      .select({
        id: priceVersions.id,
        validFrom: priceVersions.validFrom,
        energyPrice: priceVersions.energyPrice,
      })
      .from(priceVersions)
      .where(eq(priceVersions.tariffId, tariff.id))
      .orderBy(asc(priceVersions.validFrom))
    return {
      id: tariff.id,
      name: tariff.name,
      priceKind: tariff.priceKind,
      priceVersions: versions,
    }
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

export const priceVersionsRouter = router({
  /** Adds a Price Version to the default Tariff. */
  create: procedure
    .input(z.object({ validFrom: day, energyPrice }))
    .mutation(async ({ ctx, input }) => {
      const tariff = await defaultTariff(ctx.db)
      try {
        await ctx.db.insert(priceVersions).values({ tariffId: tariff.id, ...input })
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
