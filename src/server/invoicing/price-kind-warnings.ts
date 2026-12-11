import { dayOf } from '../billing/rules.ts'
import { taxRegimeOn } from '../billing/tax.ts'
import type { Db } from '../db/client.ts'
import { assignments, taxRegimeSettings } from '../db/schema.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import type { PriceKind } from './pricing.ts'
import { tariffResolution } from './tariffs.ts'

/**
 * Whether Assignments resolve to both Price Kinds, given the Price Kind of
 * the Tariff each resolves to (spec section 14.3).
 */
export function resolveToBothPriceKinds(kinds: readonly PriceKind[]): boolean {
  return kinds.includes('gross') && kinds.includes('net')
}

/**
 * The Customers whose current Assignments resolve to both Price Kinds as of
 * now: each of them gets two Invoices per period (spec sections 7.1 and
 * 14.3). Current is an Assignment whose last day has not passed. Under a Tax
 * Regime without VAT there are none, since the Price Kind has no effect.
 */
export async function customersWithBothPriceKinds(
  db: Db,
  instance: { jurisdiction: Jurisdiction; timeZone: string; now: () => Date },
): Promise<Set<string>> {
  const today = dayOf(instance.now(), instance.timeZone)
  const settings = await db.select().from(taxRegimeSettings)
  if (!taxRegimeOn(instance.jurisdiction, settings, today).chargesVat) return new Set()
  const { priceKindOf } = await tariffResolution(db)
  const current = (await db.select().from(assignments)).filter(
    (assignment) =>
      // Only an invoiced Assignment is priced by a Tariff.
      assignment.billingMode === 'invoiced' &&
      (assignment.validTo === null || assignment.validTo >= today),
  )
  const kindsOf = Map.groupBy(current, (assignment) => assignment.customerId)
  return new Set(
    [...kindsOf]
      .filter(([, ofCustomer]) => resolveToBothPriceKinds(ofCustomer.map(priceKindOf)))
      .map(([customerId]) => customerId),
  )
}
