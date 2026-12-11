import { type CostBasisMethod, coreCostBasisMethods } from '../../shared/cost-basis.ts'
import type { StatutoryCostBasis } from '../jurisdiction/jurisdiction.ts'
import { type Override, referenceValueOn } from './reference-values.ts'
import { type Day, type Period, priceVersionFor } from './rules.ts'

/**
 * The Cost Basis of a receipt-only Assignment (spec section 2.6, ADR 0002):
 * how the energy of its Transactions is valued. It takes the place a Tariff
 * has for an invoiced Assignment, and needs no database.
 */

export type CostBasis = {
  /** The method from the Assignment's start on. */
  method: CostBasisMethod
  /** The methods that take over later, each from the first day of a year (the Jurisdiction's boundary). */
  changes: readonly { validFrom: Day; method: CostBasisMethod }[]
  /** The household supplier's prices per kWh, in ten-thousandths of the currency unit. */
  householdPrices: readonly { validFrom: Day; priceE4: number }[]
}

/**
 * What a kWh is worth on a day. Quantity only has no price. A price of the
 * Jurisdiction names the Override it came from where it is not the shipped one.
 */
export type Valuation = {
  method: CostBasisMethod
  unitPriceE4: number | null
  overrideId: string | null
}

/** The method in force on a day: that of the latest change begun by then, otherwise the Assignment's. */
export function methodOn(costBasis: CostBasis, day: Day): CostBasisMethod {
  return priceVersionFor(day, costBasis.changes)?.method ?? costBasis.method
}

/**
 * How a Transaction that started on a day is valued, or nothing when the
 * method has no value for it: no household price valid by that day, or no
 * value of the statutory method for the day's year. Nothing is valued at 0 by
 * omission, and no other year stands in.
 */
export function valuationOn(
  costBasis: CostBasis,
  day: Day,
  values: {
    /** The statutory Cost Basis options of the Jurisdiction. */
    statutoryCostBases: readonly StatutoryCostBasis[]
    /** The Overrides in force. */
    overrides: readonly Override[]
  },
): Valuation | undefined {
  const method = methodOn(costBasis, day)
  if (method === 'quantityOnly') return { method, unitPriceE4: null, overrideId: null }
  if (method === 'householdSupplierPrice') {
    const price = priceVersionFor(day, costBasis.householdPrices)
    return price && { method, unitPriceE4: price.priceE4, overrideId: null }
  }
  const statutory = values.statutoryCostBases.find((each) => each.code === method)
  const value = statutory && referenceValueOn(statutory.values, values.overrides, day)
  return value && { method, unitPriceE4: value.value, overrideId: value.overrideId }
}

/** Whether a method is one the instance offers: one of the core's two, or a statutory one of the Jurisdiction. */
export function isOfferedMethod(
  method: string,
  statutoryCostBases: readonly StatutoryCostBasis[],
): boolean {
  return (
    (coreCostBasisMethods as readonly string[]).includes(method) ||
    statutoryCostBases.some((each) => each.code === method)
  )
}

function dayBefore(day: Day): Day {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
}

/**
 * Whether a method's validity can start on a day: on the Assignment's start,
 * or later on the first day after a boundary the Jurisdiction sets for a
 * Receipt Period (Germany: a 1 January).
 */
export function startsMethodValidity(
  day: Day,
  assignmentStart: Day,
  lastDayOfReceiptPeriod: (day: Day) => Day,
): boolean {
  if (day === assignmentStart) return true
  if (day < assignmentStart) return false
  const before = dayBefore(day)
  return lastDayOfReceiptPeriod(before) === before
}

/**
 * The Receipt Period of the first issued Charging Receipt that keeps a Cost
 * Basis from changing as asked, or nothing where the change is free. The
 * method of a year cannot change once a Charging Receipt for that year is
 * issued; withdrawing every Charging Receipt of the year lifts the block
 * (spec section 2.6, ADR 0006). A method begins only where a Receipt Period
 * can begin, so a Charging Receipt has the method of its first day throughout.
 */
export function methodChangeBlockedBy(
  before: CostBasis,
  after: CostBasis,
  /** The issued Charging Receipts of the Assignment. */
  issued: readonly { period: Period; withdrawn: boolean }[],
): Period | undefined {
  return issued.find(
    ({ period, withdrawn }) =>
      !withdrawn && methodOn(before, period.from) !== methodOn(after, period.from),
  )?.period
}
