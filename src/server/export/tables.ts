import type { PriceKind } from '../../shared/price-kind.ts'
import type { Day, Period } from '../billing/rules.ts'
import type {
  FrozenBuyer,
  FrozenLocation,
  FrozenRecipient,
  VatBreakdownEntry,
} from '../db/schema.ts'

/**
 * The tables of the Bookkeeping Export (spec section 9): which documents a
 * span holds, their rows, and every column with what it means in German and
 * English. Needs no database. The same in every Jurisdiction and in every UI
 * language: English column names, ISO dates, a decimal point.
 */

/** The documents issued from the first day of the span to its last, both included. */
export function issuedWithin<D extends { issuedOn: Day }>(
  documents: readonly D[],
  span: Period,
): D[] {
  return documents.filter(
    (document) => span.from <= document.issuedOn && document.issuedOn <= span.to,
  )
}

/** One row of the tax totals: the totals of a document at one VAT rate, or without VAT. */
export type TaxTotalRow = {
  number: string
  /** UNCL 5305; absent without VAT. */
  category: string | null
  /** Absent without VAT. */
  rateBasisPoints: number | null
  netCents: number
  vatCents: number
  grossCents: number
}

/**
 * The tax totals rows of an Invoice or a Cancellation Invoice: one per VAT
 * rate, and one with no VAT for what carries none, which is the whole of a
 * document without VAT. Their sums are the totals of the document.
 */
export function taxTotalRows(document: {
  number: string
  totalNetCents: number
  totalVatCents: number
  totalGrossCents: number
  vatBreakdown: readonly VatBreakdownEntry[]
}): TaxTotalRow[] {
  const rows: TaxTotalRow[] = document.vatBreakdown.map((entry) => ({
    number: document.number,
    category: entry.category,
    rateBasisPoints: entry.rateBasisPoints,
    netCents: entry.netCents,
    vatCents: entry.vatCents,
    grossCents: entry.grossCents,
  }))
  const withoutVatCents =
    document.totalNetCents - document.vatBreakdown.reduce((sum, entry) => sum + entry.netCents, 0)
  if (rows.length === 0 || withoutVatCents !== 0) {
    rows.push({
      number: document.number,
      category: null,
      rateBasisPoints: null,
      netCents: withoutVatCents,
      vatCents: 0,
      grossCents: withoutVatCents,
    })
  }
  return rows
}

/** A line as an issued document froze it, with the identifier of its Transaction. */
export type ExportLine = {
  position: number
  /** The id the Station or CitrineOS gave the Transaction. */
  transactionIdentifier: string
  startedAt: Date
  endedAt: Date | null
  stationName: string
  /** The Label of the Authorization at Issue. */
  label: string
  meterStartWh: number | null
  meterStopWh: number | null
  /** A decimal number, as stored. */
  quantity: string
  unitCode: string
  /** A decimal number, as stored; absent on a Charging Receipt with quantity only. */
  unitPrice: string | null
  amountCents: number | null
}

/** An issued Invoice or Cancellation Invoice, as the export shows it. */
export type ExportInvoice = {
  number: string
  kind: 'invoice' | 'cancellationInvoice'
  issuedOn: Day
  /** The Billing Period. */
  period: Period
  buyer: FrozenBuyer
  taxRegime: string
  priceKind: PriceKind
  currency: string
  totalNetCents: number
  totalVatCents: number
  totalGrossCents: number
  vatBreakdown: VatBreakdownEntry[]
  /** On a Cancellation Invoice: the number of the Invoice it cancels. */
  cancelsNumber: string | null
  /** On a cancelled Invoice: the number of its Cancellation Invoice. */
  cancelledByNumber: string | null
  /** As of export time. */
  paidOn: Day | null
  paymentNote: string
  /** The Location of a Station by its name; a Station without one is not in it. */
  locations: ReadonlyMap<string, FrozenLocation>
  lines: (ExportLine & {
    flatFeeCents: number
    vatCategory: string | null
    vatRateBasisPoints: number | null
  })[]
  /** The path of the original PDF in the ZIP. */
  pdfFile: string
}

/** An issued Charging Receipt, as the export shows it. */
export type ExportReceipt = {
  number: string
  issuedOn: Day
  /** The Receipt Period. */
  period: Period
  recipient: FrozenRecipient
  vehicleReference: string
  employerName: string
  employerAddress: string
  costBasisMethod: string
  currency: string
  /** Absent with quantity only. */
  totalCents: number | null
  /** As of export time. */
  withdrawnAt: Date | null
  /** On a replacement: the number of the withdrawn Charging Receipt it replaces. */
  replacesNumber: string | null
  /** On a replaced Charging Receipt: the number of its replacement. */
  replacedByNumber: string | null
  lines: ExportLine[]
  /** The path of the original PDF in the ZIP. */
  pdfFile: string
}

type Value = string | number | null
type Column<R> = { name: string; de: string; en: string; value: (row: R) => Value }
export type Table<R> = { file: string; de: string; en: string; columns: Column<R>[] }

/** An amount in the currency unit with a decimal point: `-12.05`. */
function money(cents: number | null): string | null {
  if (cents === null) return null
  const digits = String(Math.abs(cents)).padStart(3, '0')
  return `${cents < 0 ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`
}

/** A VAT rate in percent with a decimal point: `19.00`. */
const percent = (basisPoints: number | null) =>
  basisPoints === null ? null : (basisPoints / 100).toFixed(2)

/** An instant in UTC, to the second: `2026-12-11T03:13:16Z`. */
const instant = (at: Date | null) => (at === null ? null : `${at.toISOString().slice(0, 19)}Z`)

/** What a row says of the payment: nothing on a Cancellation Invoice. */
function paymentStatusOf(invoice: ExportInvoice): string | null {
  if (invoice.kind === 'cancellationInvoice') return null
  if (invoice.cancelledByNumber !== null) return 'cancelled'
  return invoice.paidOn === null ? 'open' : 'paid'
}

type Party = {
  name: string
  contactPerson?: string
  street: string
  postalCode: string
  city: string
  country: string
}

/** The Customer Number, then name and address as frozen on the document. */
const customerColumns = <R>(party: (row: R) => Party & { customerNumber: number }): Column<R>[] => [
  {
    name: 'customer_number',
    de: 'Kundennummer.',
    en: 'Customer Number.',
    value: (row) => party(row).customerNumber,
  },
  {
    name: 'customer_name',
    de: 'Name des Kunden, wie er auf dem Dokument steht.',
    en: 'Name of the Customer as printed on the document.',
    value: (row) => party(row).name,
  },
  {
    name: 'customer_contact_person',
    de: 'Ansprechperson eines Geschäftskunden, wie auf dem Dokument; leer, wenn es keine gibt oder das Dokument sie noch nicht festhielt.',
    en: 'Contact person of a business Customer, as on the document; empty where there is none or the document did not record it yet.',
    value: (row) => party(row).contactPerson ?? '',
  },
  {
    name: 'customer_street',
    de: 'Straße und Hausnummer des Kunden, wie auf dem Dokument.',
    en: 'Street and house number of the Customer, as on the document.',
    value: (row) => party(row).street,
  },
  {
    name: 'customer_postal_code',
    de: 'Postleitzahl des Kunden, wie auf dem Dokument.',
    en: 'Postal code of the Customer, as on the document.',
    value: (row) => party(row).postalCode,
  },
  {
    name: 'customer_city',
    de: 'Ort des Kunden, wie auf dem Dokument.',
    en: 'City of the Customer, as on the document.',
    value: (row) => party(row).city,
  },
  {
    name: 'customer_country',
    de: 'Land des Kunden als ISO-3166-Code, wie auf dem Dokument.',
    en: 'Country of the Customer as ISO 3166 code, as on the document.',
    value: (row) => party(row).country,
  },
]

/** What the lines of both document types share: the Transaction as the document froze it. */
const lineColumns = <L extends ExportLine>(): Column<{ number: string; line: L }>[] => [
  {
    name: 'document_number',
    de: 'Nummer des Dokuments, zu dem die Zeile gehört.',
    en: 'Number of the document the line belongs to.',
    value: (row) => row.number,
  },
  {
    name: 'position',
    de: 'Position der Zeile auf dem Dokument, ab 1.',
    en: 'Position of the line on the document, from 1.',
    value: (row) => row.line.position,
  },
  {
    name: 'transaction_id',
    de: 'Kennung des Ladevorgangs, wie sie die Ladestation bzw. CitrineOS vergeben hat.',
    en: 'Identifier of the Transaction as given by the Station or CitrineOS.',
    value: (row) => row.line.transactionIdentifier,
  },
  {
    name: 'started_at',
    de: 'Beginn des Ladevorgangs (UTC).',
    en: 'Start of the Transaction (UTC).',
    value: (row) => instant(row.line.startedAt),
  },
  {
    name: 'ended_at',
    de: 'Ende des Ladevorgangs (UTC).',
    en: 'End of the Transaction (UTC).',
    value: (row) => instant(row.line.endedAt),
  },
  {
    name: 'station',
    de: 'Name der Ladestation.',
    en: 'Name of the Station.',
    value: (row) => row.line.stationName,
  },
  {
    name: 'authorization',
    de: 'Bezeichnung der Autorisierung (z. B. der Ladekarte) zum Zeitpunkt der Ausstellung.',
    en: 'Label of the Authorization (e.g. the charging card) at Issue.',
    value: (row) => row.line.label,
  },
  {
    name: 'meter_start_wh',
    de: 'Zählerstand zu Beginn in Wh.',
    en: 'Meter reading at the start, in Wh.',
    value: (row) => row.line.meterStartWh,
  },
  {
    name: 'meter_stop_wh',
    de: 'Zählerstand am Ende in Wh.',
    en: 'Meter reading at the end, in Wh.',
    value: (row) => row.line.meterStopWh,
  },
  {
    name: 'quantity',
    de: 'Menge.',
    en: 'Quantity.',
    value: (row) => row.line.quantity,
  },
  {
    name: 'unit',
    de: 'Einheit der Menge nach UN/ECE-Empfehlung 20 (KWH = Kilowattstunde).',
    en: 'Unit of the quantity by UN/ECE Recommendation 20 (KWH = kilowatt hour).',
    value: (row) => row.line.unitCode,
  },
]

type InvoiceLineRow = { number: string; line: ExportInvoice['lines'][number]; of: ExportInvoice }
type ReceiptLineRow = { number: string; line: ExportLine }

const locationOf = (row: InvoiceLineRow) => row.of.locations.get(row.line.stationName)
const [linesHead, linesTail] = (() => {
  const all = lineColumns<ExportInvoice['lines'][number]>()
  const station = all.findIndex((column) => column.name === 'station') + 1
  return [all.slice(0, station), all.slice(station)]
})() as [Column<InvoiceLineRow>[], Column<InvoiceLineRow>[]]

export const invoiceTable: Table<ExportInvoice> = {
  file: 'invoices.csv',
  de: 'Die Rechnungen und Stornorechnungen (Korrekturdokumente), die in der Spanne ausgestellt wurden: eine Zeile je Dokument. Eine Stornorechnung trägt negative Beträge.',
  en: 'The Invoices and Cancellation Invoices (correction documents) issued in the span: one row per document. A Cancellation Invoice carries negative amounts.',
  columns: [
    {
      name: 'number',
      de: 'Nummer des Dokuments.',
      en: 'Number of the document.',
      value: (row) => row.number,
    },
    {
      name: 'kind',
      de: 'Art: invoice = Rechnung, cancellationInvoice = Stornorechnung.',
      en: 'Kind: invoice = Invoice, cancellationInvoice = Cancellation Invoice.',
      value: (row) => row.kind,
    },
    {
      name: 'issue_date',
      de: 'Ausstellungsdatum (Dokumentdatum).',
      en: 'Date of Issue (document date).',
      value: (row) => row.issuedOn,
    },
    {
      name: 'billing_period_from',
      de: 'Erster Tag des Abrechnungszeitraums.',
      en: 'First day of the Billing Period.',
      value: (row) => row.period.from,
    },
    {
      name: 'billing_period_to',
      de: 'Letzter Tag des Abrechnungszeitraums.',
      en: 'Last day of the Billing Period.',
      value: (row) => row.period.to,
    },
    ...customerColumns<ExportInvoice>((row) => row.buyer),
    {
      name: 'customer_tax_identifiers',
      de: 'Steuerliche Kennungen des Kunden, wie auf dem Dokument, als Art=Wert, mehrere durch "; " getrennt; leer, wenn es keine gibt oder das Dokument sie noch nicht festhielt.',
      en: 'Tax identifiers of the Customer, as on the document, as scheme=value, several separated by "; "; empty where there are none or the document did not record them yet.',
      value: (row) =>
        (row.buyer.taxIdentifiers ?? [])
          .map(({ scheme, value }) => `${scheme}=${value}`)
          .join('; '),
    },
    {
      name: 'tax_regime',
      de: 'Kennung der Besteuerungsart, unter der das Dokument ausgestellt wurde.',
      en: 'Code of the Tax Regime the document was issued under.',
      value: (row) => row.taxRegime,
    },
    {
      name: 'price_kind',
      de: 'Ob Preise und Zeilenbeträge des Dokuments brutto (gross) oder netto (net) sind. Ohne Umsatzsteuer: gross.',
      en: 'Whether the prices and line amounts of the document are gross or net. Without VAT: gross.',
      value: (row) => row.priceKind,
    },
    {
      name: 'currency',
      de: 'Währung aller Beträge des Dokuments (ISO 4217).',
      en: 'Currency of every amount of the document (ISO 4217).',
      value: (row) => row.currency,
    },
    {
      name: 'net_total',
      de: 'Nettosumme.',
      en: 'Net total.',
      value: (row) => money(row.totalNetCents),
    },
    {
      name: 'vat_total',
      de: 'Umsatzsteuer gesamt; 0.00 ohne Umsatzsteuer.',
      en: 'VAT total; 0.00 without VAT.',
      value: (row) => money(row.totalVatCents),
    },
    {
      name: 'gross_total',
      de: 'Bruttosumme.',
      en: 'Gross total.',
      value: (row) => money(row.totalGrossCents),
    },
    {
      name: 'cancels_number',
      de: 'Bei einer Stornorechnung: Nummer der Rechnung, die sie storniert.',
      en: 'On a Cancellation Invoice: number of the Invoice it cancels.',
      value: (row) => row.cancelsNumber,
    },
    {
      name: 'cancelled_by_number',
      de: 'Bei einer stornierten Rechnung: Nummer ihrer Stornorechnung. Stand zum Zeitpunkt des Exports.',
      en: 'On a cancelled Invoice: number of its Cancellation Invoice. As of export time.',
      value: (row) => row.cancelledByNumber,
    },
    {
      name: 'payment_status',
      de: 'Zahlungsstatus zum Zeitpunkt des Exports: open = offen, paid = bezahlt, cancelled = storniert. Leer bei einer Stornorechnung.',
      en: 'Payment status as of export time: open, paid or cancelled. Empty on a Cancellation Invoice.',
      value: paymentStatusOf,
    },
    {
      name: 'paid_on',
      de: 'Zahlungsdatum, soweit eines erfasst ist. Stand zum Zeitpunkt des Exports.',
      en: 'Paid date where one is recorded. As of export time.',
      value: (row) => row.paidOn,
    },
    {
      name: 'payment_note',
      de: 'Notiz zur Zahlung. Stand zum Zeitpunkt des Exports.',
      en: 'Note on the payment. As of export time.',
      value: (row) => row.paymentNote,
    },
    {
      name: 'pdf_file',
      de: 'Pfad des Original-PDFs in diesem ZIP.',
      en: 'Path of the original PDF in this ZIP.',
      value: (row) => row.pdfFile,
    },
  ],
}

export const invoiceTaxTotalsTable: Table<TaxTotalRow> = {
  file: 'invoice_tax_totals.csv',
  de: 'Die Steuersummen der Rechnungen und Stornorechnungen: eine Zeile je Dokument und Umsatzsteuersatz. Ein Dokument ohne Umsatzsteuer hat eine Zeile ohne Steuersatz. Die Summen der Zeilen eines Dokuments ergeben seine Summen in invoices.csv.',
  en: 'The tax totals of the Invoices and Cancellation Invoices: one row per document and VAT rate. A document without VAT has one row with no VAT rate. The rows of a document add up to its totals in invoices.csv.',
  columns: [
    {
      name: 'document_number',
      de: 'Nummer des Dokuments.',
      en: 'Number of the document.',
      value: (row) => row.number,
    },
    {
      name: 'vat_category',
      de: 'Umsatzsteuerkategorie nach UNCL 5305 (z. B. S = Regelsteuersatz). Leer ohne Umsatzsteuer.',
      en: 'VAT category by UNCL 5305 (e.g. S = standard rate). Empty without VAT.',
      value: (row) => row.category,
    },
    {
      name: 'vat_rate',
      de: 'Umsatzsteuersatz in Prozent. Leer ohne Umsatzsteuer.',
      en: 'VAT rate in percent. Empty without VAT.',
      value: (row) => percent(row.rateBasisPoints),
    },
    {
      name: 'net',
      de: 'Nettobetrag zu diesem Steuersatz.',
      en: 'Net amount at this rate.',
      value: (row) => money(row.netCents),
    },
    {
      name: 'vat',
      de: 'Umsatzsteuer zu diesem Steuersatz; 0.00 ohne Umsatzsteuer.',
      en: 'VAT at this rate; 0.00 without VAT.',
      value: (row) => money(row.vatCents),
    },
    {
      name: 'gross',
      de: 'Bruttobetrag zu diesem Steuersatz.',
      en: 'Gross amount at this rate.',
      value: (row) => money(row.grossCents),
    },
  ],
}

export const invoiceLinesTable: Table<InvoiceLineRow> = {
  file: 'invoice_lines.csv',
  de: 'Die Zeilen der Rechnungen und Stornorechnungen: eine Zeile je Ladevorgang. Die Beträge der Zeilen eines Dokuments ergeben seine Bruttosumme (price_kind gross) bzw. seine Nettosumme (price_kind net).',
  en: 'The lines of the Invoices and Cancellation Invoices: one row per Transaction. The amounts of the lines of a document add up to its gross total (price_kind gross) or its net total (price_kind net).',
  columns: [
    ...linesHead,
    {
      name: 'location_name',
      de: 'Name des Standorts der Ladestation, soweit das Dokument einen nennt.',
      en: 'Name of the Location of the Station, where the document names one.',
      value: (row) => locationOf(row)?.name ?? null,
    },
    {
      name: 'location_street',
      de: 'Straße und Hausnummer des Standorts.',
      en: 'Street and house number of the Location.',
      value: (row) => locationOf(row)?.street ?? null,
    },
    {
      name: 'location_postal_code',
      de: 'Postleitzahl des Standorts.',
      en: 'Postal code of the Location.',
      value: (row) => locationOf(row)?.postalCode ?? null,
    },
    {
      name: 'location_city',
      de: 'Ort des Standorts.',
      en: 'City of the Location.',
      value: (row) => locationOf(row)?.city ?? null,
    },
    {
      name: 'location_country',
      de: 'Land des Standorts.',
      en: 'Country of the Location.',
      value: (row) => locationOf(row)?.country ?? null,
    },
    ...linesTail,
    {
      name: 'unit_price',
      de: 'Preis je Einheit, brutto oder netto nach price_kind des Dokuments.',
      en: 'Price per unit, gross or net by the price_kind of the document.',
      value: (row) => row.line.unitPrice,
    },
    {
      name: 'flat_fee',
      de: 'Pauschale je Ladevorgang, im Betrag der Zeile enthalten; 0.00 ohne Pauschale.',
      en: 'Flat fee per Transaction, contained in the amount of the line; 0.00 for none.',
      value: (row) => money(row.line.flatFeeCents),
    },
    {
      name: 'vat_category',
      de: 'Umsatzsteuerkategorie der Zeile nach UNCL 5305.',
      en: 'VAT category of the line by UNCL 5305.',
      value: (row) => row.line.vatCategory,
    },
    {
      name: 'vat_rate',
      de: 'Umsatzsteuersatz der Zeile in Prozent. Leer ohne Umsatzsteuer.',
      en: 'VAT rate of the line in percent. Empty without VAT.',
      value: (row) => percent(row.line.vatRateBasisPoints),
    },
    {
      name: 'amount',
      de: 'Betrag der Zeile, brutto oder netto nach price_kind des Dokuments.',
      en: 'Amount of the line, gross or net by the price_kind of the document.',
      value: (row) => money(row.line.amountCents),
    },
  ],
}

export const receiptTable: Table<ExportReceipt> = {
  file: 'charging_receipts.csv',
  de: 'Die Ladebelege, die in der Spanne ausgestellt wurden, zurückgezogene eingeschlossen: eine Zeile je Ladebeleg. Ein Ladebeleg ist keine Rechnung, weist keine Umsatzsteuer aus und ist kein Umsatz des Betreibers.',
  en: 'The Charging Receipts issued in the span, withdrawn ones included: one row per Charging Receipt. A Charging Receipt is not an invoice, shows no VAT and is no revenue of the Operator.',
  columns: [
    {
      name: 'number',
      de: 'Nummer des Ladebelegs.',
      en: 'Number of the Charging Receipt.',
      value: (row) => row.number,
    },
    {
      name: 'issue_date',
      de: 'Ausstellungsdatum (Dokumentdatum).',
      en: 'Date of Issue (document date).',
      value: (row) => row.issuedOn,
    },
    {
      name: 'receipt_period_from',
      de: 'Erster Tag des Belegzeitraums.',
      en: 'First day of the Receipt Period.',
      value: (row) => row.period.from,
    },
    {
      name: 'receipt_period_to',
      de: 'Letzter Tag des Belegzeitraums.',
      en: 'Last day of the Receipt Period.',
      value: (row) => row.period.to,
    },
    ...customerColumns<ExportReceipt>((row) => row.recipient),
    {
      name: 'vehicle_reference',
      de: 'Fahrzeugangabe (z. B. das Kennzeichen), wie auf dem Ladebeleg.',
      en: 'Vehicle reference (e.g. the licence plate), as on the Charging Receipt.',
      value: (row) => row.vehicleReference,
    },
    {
      name: 'employer_name',
      de: 'Name des Arbeitgebers, soweit der Ladebeleg einen nennt.',
      en: 'Name of the employer, where the Charging Receipt names one.',
      value: (row) => row.employerName,
    },
    {
      name: 'employer_address',
      de: 'Anschrift des Arbeitgebers, soweit der Ladebeleg eine nennt.',
      en: 'Address of the employer, where the Charging Receipt names one.',
      value: (row) => row.employerAddress,
    },
    {
      name: 'cost_basis_method',
      de: 'Kennung der Methode der Kostenbasis, nach der die Ladevorgänge bewertet sind.',
      en: 'Code of the Cost Basis method the Transactions are valued by.',
      value: (row) => row.costBasisMethod,
    },
    {
      name: 'currency',
      de: 'Währung aller Beträge des Ladebelegs (ISO 4217).',
      en: 'Currency of every amount of the Charging Receipt (ISO 4217).',
      value: (row) => row.currency,
    },
    {
      name: 'total',
      de: 'Summe der Zeilenbeträge, brutto. Leer bei einem Ladebeleg, der nur Mengen ausweist.',
      en: 'Sum of the line amounts, gross. Empty on a Charging Receipt that states quantities only.',
      value: (row) => money(row.totalCents),
    },
    {
      name: 'withdrawn',
      de: 'true, wenn der Ladebeleg zum Zeitpunkt des Exports zurückgezogen ist, sonst false.',
      en: 'true if the Charging Receipt is withdrawn as of export time, otherwise false.',
      value: (row) => String(row.withdrawnAt !== null),
    },
    {
      name: 'withdrawn_at',
      de: 'Zeitpunkt der Rücknahme (UTC). Leer, wenn nicht zurückgezogen.',
      en: 'Time of the Withdrawal (UTC). Empty if not withdrawn.',
      value: (row) => instant(row.withdrawnAt),
    },
    {
      name: 'replaces_number',
      de: 'Bei einem Ersatzbeleg: Nummer des zurückgezogenen Ladebelegs, den er ersetzt.',
      en: 'On a replacement: number of the withdrawn Charging Receipt it replaces.',
      value: (row) => row.replacesNumber,
    },
    {
      name: 'replaced_by_number',
      de: 'Bei einem ersetzten Ladebeleg: Nummer des Ersatzbelegs. Stand zum Zeitpunkt des Exports.',
      en: 'On a replaced Charging Receipt: number of its replacement. As of export time.',
      value: (row) => row.replacedByNumber,
    },
    {
      name: 'pdf_file',
      de: 'Pfad des Original-PDFs in diesem ZIP.',
      en: 'Path of the original PDF in this ZIP.',
      value: (row) => row.pdfFile,
    },
  ],
}

export const receiptLinesTable: Table<ReceiptLineRow> = {
  file: 'charging_receipt_lines.csv',
  de: 'Die Zeilen der Ladebelege: eine Zeile je Ladevorgang. Die Beträge der Zeilen eines Ladebelegs ergeben seine Summe in charging_receipts.csv.',
  en: 'The lines of the Charging Receipts: one row per Transaction. The amounts of the lines of a Charging Receipt add up to its total in charging_receipts.csv.',
  columns: [
    ...lineColumns<ExportLine>(),
    {
      name: 'unit_price',
      de: 'Wert je kWh nach der Kostenbasis, brutto. Leer bei einem Ladebeleg, der nur Mengen ausweist.',
      en: 'Value per kWh by the Cost Basis, gross. Empty on a Charging Receipt that states quantities only.',
      value: (row) => row.line.unitPrice,
    },
    {
      name: 'amount',
      de: 'Betrag der Zeile, brutto. Leer bei einem Ladebeleg, der nur Mengen ausweist.',
      en: 'Amount of the line, gross. Empty on a Charging Receipt that states quantities only.',
      value: (row) => money(row.line.amountCents),
    },
  ],
}

/**
 * A purged document (spec section 12.4): what its stub kept. The export shows
 * the number, the kind, the date of Issue and the Customer Number, and has
 * nothing else of it: no amounts, no lines and no PDF.
 */
export type ExportStub = {
  number: string
  kind: 'invoice' | 'cancellationInvoice' | 'chargingReceipt'
  issuedOn: Day
  customerNumber: number
}

export const purgedDocumentsTable: Table<ExportStub> = {
  file: 'purged_documents.csv',
  de: 'Die Dokumente, die in der Spanne ausgestellt und nach Ablauf ihrer Aufbewahrungsfrist gelöscht wurden: eine Zeile je Dokument. Von ihnen gibt es nur noch diese Angaben; in den übrigen Tabellen und bei den PDFs fehlen sie.',
  en: 'The documents issued in the span that were purged after their Retention Period ended: one row per document. Only this data is left of them; they are in none of the other tables and have no PDF.',
  columns: [
    {
      name: 'number',
      de: 'Nummer des Dokuments.',
      en: 'Number of the document.',
      value: (row) => row.number,
    },
    {
      name: 'kind',
      de: 'Art: invoice = Rechnung, cancellationInvoice = Stornorechnung, chargingReceipt = Ladebeleg.',
      en: 'Kind: invoice = Invoice, cancellationInvoice = Cancellation Invoice, chargingReceipt = Charging Receipt.',
      value: (row) => row.kind,
    },
    {
      name: 'issue_date',
      de: 'Ausstellungsdatum.',
      en: 'Date of Issue.',
      value: (row) => row.issuedOn,
    },
    {
      name: 'customer_number',
      de: 'Kundennummer.',
      en: 'Customer Number.',
      value: (row) => row.customerNumber,
    },
  ],
}

/**
 * A table as CSV by RFC 4180: UTF-8, comma-separated, a header line, CRLF
 * line ends. A field is quoted where a comma, a quote or a line break is in it.
 */
export function csv(header: readonly string[], rows: readonly (readonly Value[])[]): string {
  const field = (value: Value) => {
    const text = value === null ? '' : String(value)
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
  }
  return [header, ...rows].map((row) => `${row.map(field).join(',')}\r\n`).join('')
}

/** A table with its rows as a CSV file. */
export function csvOf<R>(table: Table<R>, rows: readonly R[]): string {
  return csv(
    table.columns.map((column) => column.name),
    rows.map((row) => table.columns.map((column) => column.value(row))),
  )
}

/** The six tables of an export over these documents, each as a CSV file by its file name. */
export function tablesOf(
  invoices: readonly ExportInvoice[],
  receipts: readonly ExportReceipt[],
  purged: readonly ExportStub[] = [],
): { file: string; content: string }[] {
  return [
    { file: invoiceTable.file, content: csvOf(invoiceTable, invoices) },
    {
      file: invoiceTaxTotalsTable.file,
      content: csvOf(invoiceTaxTotalsTable, invoices.flatMap(taxTotalRows)),
    },
    {
      file: invoiceLinesTable.file,
      content: csvOf(
        invoiceLinesTable,
        invoices.flatMap((of) => of.lines.map((line) => ({ number: of.number, line, of }))),
      ),
    },
    { file: receiptTable.file, content: csvOf(receiptTable, receipts) },
    {
      file: receiptLinesTable.file,
      content: csvOf(
        receiptLinesTable,
        receipts.flatMap((of) => of.lines.map((line) => ({ number: of.number, line }))),
      ),
    },
    { file: purgedDocumentsTable.file, content: csvOf(purgedDocumentsTable, purged) },
  ]
}

/** Every table of the export, for the description file. */
export const tables: readonly Table<never>[] = [
  invoiceTable,
  invoiceTaxTotalsTable,
  invoiceLinesTable,
  receiptTable,
  receiptLinesTable,
  purgedDocumentsTable,
]
