import { isNull } from 'drizzle-orm'
import type { CostBasisMethod } from '../../shared/cost-basis.ts'
import type { Db } from '../db/client.ts'
import { costBasisChanges, householdPrices, overrides } from '../db/schema.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import { type CostBasis, type Valuation, valuationOn } from './cost-basis.ts'
import type { Day } from './rules.ts'

/**
 * How the Transactions of the receipt-only Assignments are valued, as of now:
 * the Cost Basis of each as the database holds it, with the statutory options
 * of the Jurisdiction and the Overrides in force (spec section 2.6).
 */
export async function costBasisResolution(db: Db, jurisdiction: Jurisdiction) {
  const changes = Map.groupBy(await db.select().from(costBasisChanges), (it) => it.assignmentId)
  const prices = Map.groupBy(await db.select().from(householdPrices), (it) => it.assignmentId)
  const values = {
    statutoryCostBases: jurisdiction.statutoryCostBases,
    overrides: await db
      .select({
        id: overrides.id,
        series: overrides.series,
        validFrom: overrides.validFrom,
        value: overrides.value,
      })
      .from(overrides)
      .where(isNull(overrides.removedAt)),
  }
  /** The Cost Basis of an Assignment; an invoiced one has none. */
  const costBasisOf = (assignment: {
    id: string
    costBasisMethod: CostBasisMethod | null
  }): CostBasis | undefined =>
    assignment.costBasisMethod === null
      ? undefined
      : {
          method: assignment.costBasisMethod,
          changes: changes.get(assignment.id) ?? [],
          householdPrices: (prices.get(assignment.id) ?? []).map(({ validFrom, price }) => ({
            validFrom,
            priceE4: price,
          })),
        }
  return {
    costBasisOf,
    /** How the Cost Basis values a Transaction that started on a day, or nothing where it has no value. */
    valuationOn: (costBasis: CostBasis, day: Day): Valuation | undefined =>
      valuationOn(costBasis, day, values),
    /**
     * For a receipt-only Assignment, whether its Cost Basis has a value for a
     * Transaction that started on the day; nothing for an invoiced Assignment.
     */
    valuedByCostBasis(
      assignment: { id: string; costBasisMethod: CostBasisMethod | null },
      day: Day,
    ): boolean | undefined {
      const costBasis = costBasisOf(assignment)
      return costBasis && valuationOn(costBasis, day, values) !== undefined
    },
  }
}
