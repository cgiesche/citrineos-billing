/**
 * The reasons the API gives when it refuses what a User asked for. The API
 * sends the reason as the error message; the web UI has a text for each.
 */
export const refusals = [
  'notFound',
  'syncFailed',
  'noTransactionsForDraft',
  'issueBlocked',
  'notADraft',
  'priceVersionExists',
  'priceVersionOnIssuedInvoice',
  'tariffIsDefault',
  'tariffArchived',
  'tariffOnIssuedInvoice',
  'tariffOnAssignment',
  'assignmentOnIssuedInvoice',
  'assignmentOnDraft',
  'assignmentEndsBeforeItStarts',
] as const

export type Refusal = (typeof refusals)[number]
