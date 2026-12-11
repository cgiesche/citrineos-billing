/**
 * The Cost Basis methods of the core (spec section 2.6): always available,
 * whatever the Jurisdiction. A Jurisdiction adds statutory ones, each named
 * by its own code.
 */
export const coreCostBasisMethods = ['householdSupplierPrice', 'quantityOnly'] as const

export type CoreCostBasisMethod = (typeof coreCostBasisMethods)[number]

/** A Cost Basis method: one of the core's, or the code of a statutory one. */
export type CostBasisMethod = CoreCostBasisMethod | (string & {})
