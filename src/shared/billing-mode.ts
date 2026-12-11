/**
 * How the Transactions of an Assignment are billed: invoiced to the Customer,
 * or receipt-only, where they reach a Charging Receipt and no Invoice.
 */
export const billingModes = ['invoiced', 'receiptOnly'] as const
export type BillingMode = (typeof billingModes)[number]
