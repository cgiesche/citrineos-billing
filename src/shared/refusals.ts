/**
 * The reasons the API gives when it refuses what a User asked for. The API
 * sends the reason as the error message; the web UI has a text for each.
 */
export const refusals = [
  'notFound',
  'syncFailed',
  'syncRunning',
  'syncSchemaMismatch',
  'noTransactionsForDraft',
  'issueBlocked',
  'notADraft',
  'notAnIssuedInvoice',
  'invoiceAlreadyCancelled',
  'cancellationInvoiceCannotBeCancelled',
  'noPaymentStatus',
  'notAnIssuedChargingReceipt',
  'chargingReceiptAlreadyWithdrawn',
  'discrepancyNotOpen',
  'priceVersionExists',
  'priceVersionOnIssuedInvoice',
  'tariffIsDefault',
  'tariffArchived',
  'tariffOnIssuedInvoice',
  'tariffOnAssignment',
  'assignmentOnIssuedInvoice',
  'assignmentLeavesIssuedTransaction',
  'assignmentEndsBeforeItStarts',
  'receiptOnlyHasNoTariff',
  'assignmentNotReceiptOnly',
  'employerNameMissing',
  'costBasisMissing',
  'costBasisMethodUnknown',
  'costBasisMethodStart',
  'costBasisMethodBlocked',
  'periodEndsBeforeItStarts',
  'periodOverlap',
  'transactionOnIssuedDocument',
  'transactionAlreadyDismissed',
  'transactionNotDismissed',
  'transactionNotHeld',
  'transactionNotReleasable',
  'ibanInvalid',
  'bicInvalid',
  'logoTooLarge',
  'logoUnreadable',
  'numberCouldRepeat',
  'numberFormatOfOtherRange',
  'numberFormatNotAllowed',
  'overrideExists',
  'overrideNotForAYear',
  'emailNotConfigured',
  'cancelledInvoiceNotEmailed',
  'withdrawnChargingReceiptNotEmailed',
  'archivedCustomerNotEmailed',
  'userWithoutEmail',
  'customerArchived',
  'customerNotArchived',
  'customerHasIssuedDocuments',
  'customerWithoutIssuedDocuments',
  'customerArchiveBlocked',
  'notPurgeable',
  'purgeLeavesDocumentBehind',
  'horizonBeyondRetentionPeriod',
  'retentionPeriodBelowHorizon',
  'userHasActs',
] as const

export type Refusal = (typeof refusals)[number]

/**
 * The Assignment or Exemption a period overlaps: what the API sends along
 * with the refusal `periodOverlap`, so that the web UI can name the entry.
 */
export type PeriodConflict = {
  kind: 'assignment' | 'exemption'
  validFrom: string
  validTo: string | null
  /** The Customer of an Assignment. */
  customerName: string | null
}
