import type { Db } from '../db/client.ts'
import { priceVersions, tariffs } from '../db/schema.ts'
import type { PriceKind, PriceVersion } from './pricing.ts'

/**
 * Which Tariff prices the Transactions of an Assignment, as of now: the one
 * the Assignment names, otherwise the default Tariff (spec section 2.3). An
 * archived Tariff goes on pricing the Assignments that name it.
 */
export async function tariffResolution(db: Db) {
  const all = await db
    .select({ id: tariffs.id, priceKind: tariffs.priceKind, isDefault: tariffs.isDefault })
    .from(tariffs)
  const defaultTariff = all.find((tariff) => tariff.isDefault)
  if (!defaultTariff) throw new Error('there is no default Tariff')
  const kinds = new Map(all.map((tariff) => [tariff.id, tariff.priceKind]))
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
    /** The Price Versions that can price a Transaction of the Assignment. */
    priceVersionsOf(assignment: { tariffId: string | null }): readonly PriceVersion[] {
      return byTariff.get(assignment.tariffId ?? defaultTariff.id) ?? []
    },
    /** The Price Kind of the Tariff that prices the Transactions of the Assignment. */
    priceKindOf(assignment: { tariffId: string | null }): PriceKind {
      return kinds.get(assignment.tariffId ?? defaultTariff.id) ?? defaultTariff.priceKind
    },
  }
}
