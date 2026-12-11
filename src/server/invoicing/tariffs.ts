import { eq } from 'drizzle-orm'
import type { Db } from '../db/client.ts'
import { priceVersions, tariffs } from '../db/schema.ts'
import type { PriceVersion } from './pricing.ts'

/**
 * Which Tariff prices the Transactions of an Assignment, as of now: the one
 * the Assignment names, otherwise the default Tariff (spec section 2.3). An
 * archived Tariff goes on pricing the Assignments that name it.
 */
export async function tariffResolution(db: Db) {
  const [defaultTariff] = await db
    .select({ id: tariffs.id })
    .from(tariffs)
    .where(eq(tariffs.isDefault, true))
  if (!defaultTariff) throw new Error('there is no default Tariff')
  const versions = await db
    .select({
      id: priceVersions.id,
      tariffId: priceVersions.tariffId,
      validFrom: priceVersions.validFrom,
      energyPrice: priceVersions.energyPrice,
      flatFeeCents: priceVersions.flatFeeCents,
    })
    .from(priceVersions)
  const byTariff = Map.groupBy(versions, (version) => version.tariffId)
  return {
    /**
     * The Price Versions that can price a Transaction of the Assignment. A
     * Transaction no Assignment covers any more is priced by the default Tariff.
     */
    priceVersionsOf(assignment: { tariffId: string | null } | undefined): readonly PriceVersion[] {
      return byTariff.get(assignment?.tariffId ?? defaultTariff.id) ?? []
    },
  }
}
