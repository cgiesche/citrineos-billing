import type { Day } from '../billing/rules.ts'
import type { BankDetails } from '../db/schema.ts'

/**
 * How an Invoice is paid (spec sections 5.4 and 6): the due date, and the
 * payload of the EPC QR code for the bank transfer.
 */

/** The due date: the Invoice date plus the payment term in whole days. */
export function dueDate(issuedOn: Day, paymentTermDays: number): Day {
  // A day is a calendar date: counted in UTC, no change of the clocks moves it.
  const date = new Date(`${issuedOn}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + paymentTermDays)
  return date.toISOString().slice(0, 10)
}

/**
 * The payment status of an issued Invoice: open or paid. "Overdue" is a hint
 * on an open Invoice whose due date has passed, not a status of its own.
 */
export type PaymentStatus = { status: 'open' | 'paid'; overdue: boolean }

/**
 * The payment status of an issued Invoice as of `today`. A cancelled Invoice
 * is neither open nor overdue and a Cancellation Invoice has no payment
 * status (spec section 21): for both there is none.
 */
export function paymentStatus(
  invoice: {
    /** Whether the document is a Cancellation Invoice. */
    cancellationInvoice: boolean
    /** Whether a Cancellation Invoice has cancelled it. */
    cancelled: boolean
    paidOn: Day | null
    /** Absent on an Invoice issued before the payment term existed. */
    dueOn: Day | null
  },
  today: Day,
): PaymentStatus | null {
  if (invoice.cancellationInvoice || invoice.cancelled) return null
  if (invoice.paidOn !== null) return { status: 'paid', overdue: false }
  return { status: 'open', overdue: invoice.dueOn !== null && invoice.dueOn < today }
}

/** The largest amount an EPC QR code can hold: 999,999,999.99. */
const EPC_MAX_CENTS = 99_999_999_999
/** How many characters of the account holder's name the format allows. */
const EPC_NAME_LENGTH = 70
/** How many characters of remittance text the format allows. */
const EPC_REMITTANCE_LENGTH = 140

/**
 * The payload of the EPC QR code ("GiroCode") for a SEPA credit transfer of
 * the total, by EPC069-12 in version 002, which needs no BIC. Absent unless an
 * IBAN is stored, the currency is EUR and the total is positive, and for a
 * total the format cannot hold.
 */
export function epcQrPayload(payment: {
  /** Absent when the Operator states no IBAN. */
  bank: BankDetails | null
  /** ISO 4217. */
  currency: string
  totalCents: number
  /** The payment reference: the Invoice number. */
  reference: string
}): string | null {
  const { bank, currency, totalCents, reference } = payment
  if (!bank || bank.iban === '') return null
  if (currency !== 'EUR') return null
  if (totalCents <= 0 || totalCents > EPC_MAX_CENTS) return null
  const cents = String(totalCents).padStart(3, '0')
  return [
    'BCD',
    '002',
    // The character set: UTF-8.
    '1',
    'SCT',
    bank.bic,
    bank.accountHolder.slice(0, EPC_NAME_LENGTH),
    bank.iban,
    `EUR${cents.slice(0, -2)}.${cents.slice(-2)}`,
    // No purpose code and no structured reference: the Invoice number is text.
    '',
    '',
    reference.slice(0, EPC_REMITTANCE_LENGTH),
  ].join('\n')
}
