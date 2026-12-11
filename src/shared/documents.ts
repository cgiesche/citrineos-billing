/**
 * What the Documents list can be narrowed to (spec sections 14.1 and 5.9):
 * the filter tabs, and the documents with a Discrepancy that is not
 * acknowledged. The API takes the name and the web UI has a text for each.
 */
export const documentFilters = ['all', 'invoices', 'chargingReceipts', 'open', 'toCheck'] as const

export type DocumentFilter = (typeof documentFilters)[number]

/** How many of the documents issued most recently the Overview shows. */
export const recentlyIssuedCount = 5
