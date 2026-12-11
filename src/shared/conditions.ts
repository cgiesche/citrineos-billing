/**
 * What a Transaction can be (spec section 2.9). A Transaction is in exactly
 * one condition at a time; the API names it and the web UI has a text for each.
 */
export const transactionConditions = [
  'zeroQuantity',
  'dismissed',
  'held',
  'unassigned',
  'exempt',
  /** Attributed to an Archived Customer and on no valid issued document (spec section 12.1). */
  'ofArchivedCustomer',
  'notPriceable',
  'uninvoiced',
  /** The counterpart of `uninvoiced` for a receipt-only Assignment. */
  'unreceipted',
  'onDraft',
  'onIssuedDocument',
] as const

export type TransactionCondition = (typeof transactionConditions)[number]

/**
 * Why a Transaction is a Held Transaction: what puts its quantity in doubt
 * (spec section 2.9). The API names the reason and the web UI has a text for each.
 */
export const holdReasons = ['readingMissing', 'readingsBackwards', 'totalContradicts'] as const

export type HoldReason = (typeof holdReasons)[number]

/**
 * Why a line of a Draft is a blocked line, without an amount (spec section
 * 5.1): its Transaction became a Held Transaction, or lost its price.
 */
export type LineBlock = { reason: 'held'; hold: HoldReason } | { reason: 'noPrice' }
