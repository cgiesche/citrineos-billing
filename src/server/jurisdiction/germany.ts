import type { MeteringStatement } from '../../shared/metering-statement.ts'
import type { Day } from '../billing/rules.ts'
import type { PartyIdentifier } from '../db/schema.ts'

/**
 * Germany: every rule, value and text of this service that follows from
 * German law or is worded for a German document sits in this one module, so
 * that extracting the Jurisdiction interface later is a move (spec sections
 * 13 and 22). Nothing outside it knows a VAT rate, what an Invoice must
 * contain, or a document text.
 */

type Party = {
  name: string
  /** A second name line, where the party has one. */
  nameLine2?: string
  street: string
  postalCode: string
  city: string
  country: string
}

/** Why a Draft cannot be issued yet: a piece of mandatory content is missing. */
export type MissingForIssue =
  | 'operatorName'
  | 'operatorAddress'
  | 'operatorTaxIdentifier'
  | 'customerName'
  | 'customerAddress'

/** The schemes of the Operator's tax identifiers; an Invoice needs one of them. */
const operatorTaxIdentifierSchemes = ['steuernummer', 'ustIdNr'] as const
export type OperatorTaxIdentifierScheme = (typeof operatorTaxIdentifierSchemes)[number]

/** The schemes of a Customer's tax identifiers: an optional VAT ID, for a business only. */
const customerTaxIdentifierSchemes = ['ustIdNr'] as const

const hasAddress = (party: Party) =>
  [party.street, party.postalCode, party.city, party.country].every((part) => part.trim() !== '')

const regions = new Intl.DisplayNames('de', { type: 'region' })

export const germany = {
  code: 'DE',
  /** ISO 4217. */
  currency: 'EUR',
  /** How dates, numbers and money are written on a German document. */
  locale: 'de-DE',
  /** The only Tax Regime so far: regular VAT. */
  taxRegime: 'regularVat',
  /** Charging is a supply of goods at the standard rate (§ 12 Abs. 1 UStG). */
  vat: {
    /** UNCL 5305: standard rate. */
    category: 'S',
    /** The rate on the day a Transaction ended, in basis points. */
    rateBasisPointsOn: (_day: Day) => 1900,
  },
  operatorTaxIdentifierSchemes,
  customerTaxIdentifierSchemes,

  /**
   * What § 14 Abs. 4 UStG demands of an Invoice and the master data may
   * still lack: both names and addresses and a tax identifier of the Operator,
   * Steuernummer or USt-IdNr. (spec section 13.2).
   */
  missingForIssue(operator: Party & { taxIdentifiers: PartyIdentifier[] }, customer: Party) {
    const missing: MissingForIssue[] = []
    if (operator.name.trim() === '') missing.push('operatorName')
    if (!hasAddress(operator)) missing.push('operatorAddress')
    const identified = operator.taxIdentifiers.some(
      ({ scheme, value }) =>
        (operatorTaxIdentifierSchemes as readonly string[]).includes(scheme) && value.trim() !== '',
    )
    if (!identified) missing.push('operatorTaxIdentifier')
    if (customer.name.trim() === '') missing.push('customerName')
    if (!hasAddress(customer)) missing.push('customerAddress')
    return missing
  },

  /** A postal address as printed: the country only where it is not Germany. */
  addressLines(party: Party): string[] {
    const country = party.country.trim().toUpperCase()
    return [
      party.name,
      party.nameLine2 ?? '',
      party.street,
      `${party.postalCode} ${party.city}`.trim(),
      country === '' || country === 'DE' ? '' : (regions.of(country) ?? country),
    ].filter((line) => line !== '')
  },

  /** A meter serial number as printed beside the name of its Station. */
  meterSerialNumber: (number: string) => `Zählernummer ${number}`,

  /**
   * The disclosure text of a Station, by its Metering Statement: where the
   * quantities of its lines come from. A legal text, decided word for word
   * (spec section 13.4); it claims no conformity with calibration law, and
   * without a meter serial number the bracket is left out.
   */
  disclosureText(station: {
    name: string
    meterSerialNumber: string | null
    meteringStatement: MeteringStatement
  }): string {
    const meter =
      station.meteringStatement === 'conformityAssessedMeter'
        ? 'des konformitätsbewerteten Zählers (MID)'
        : 'des Zählers'
    const number = station.meterSerialNumber
      ? ` (${germany.meterSerialNumber(station.meterSerialNumber)})`
      : ''
    const signedRecords = {
      notStated: '',
      conformityAssessedMeter: ' Signierte Messdatensätze liegen nicht vor.',
      signedRecords:
        ' Signierte Messdatensätze der Ladestation stellt der Betreiber auf Anfrage bereit.',
    }[station.meteringStatement]
    return `Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand ${meter} der Ladestation ${station.name}${number}. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen.${signedRecords}`
  },

  /** The texts of an Invoice. */
  invoice: {
    title: 'Rechnung',
    draftWatermark: 'ENTWURF',
    /** The name of the PDF file; a Draft has no number. */
    fileName: (number: string | null) => `Rechnung-${number ?? 'Entwurf'}.pdf`,
    number: 'Rechnungsnummer',
    date: 'Rechnungsdatum',
    customerNumber: 'Kundennummer',
    /** The Customer Reference. */
    customerReference: 'Ihr Zeichen',
    period: 'Abrechnungszeitraum',
    /** Type of the supply; the Billing Period serves as its time. */
    supply: 'Lieferung von Ladestrom. Der Abrechnungszeitraum ist der Leistungszeitraum.',
    taxIdentifier: { steuernummer: 'Steuernummer', ustIdNr: 'USt-IdNr.' } satisfies Record<
      OperatorTaxIdentifierScheme,
      string
    > as Record<string, string | undefined>,
    /** The labels of the sender block; a website needs none. */
    contact: { email: 'E-Mail', phone: 'Telefon' },
    columns: {
      start: 'Beginn',
      end: 'Ende',
      station: 'Ladestation',
      label: 'Autorisierung',
      meterStart: 'Zählerstand Beginn (kWh)',
      meterStop: 'Zählerstand Ende (kWh)',
      quantity: 'Menge (kWh)',
      // The headers state the Price Kind: the prices are gross.
      unitPrice: 'Preis je kWh (inkl. USt.)',
      flatFee: 'Pauschale (inkl. USt.)',
      amount: 'Betrag (inkl. USt.)',
    },
    totals: {
      gross: 'Gesamtbetrag (brutto)',
      includedVat: (rate: string) => `darin enthaltene Umsatzsteuer (${rate})`,
      net: 'Nettobetrag',
    },
    /** The payment block: by when and how to pay. */
    payment: {
      title: 'Zahlung',
      payableBy: (date: string) => `Zahlbar bis zum ${date} ohne Abzug.`,
      payableImmediately: 'Zahlbar sofort ohne Abzug.',
      /** On the preview of a Draft, which has no Invoice date to count from. */
      payableWithin: (days: number) =>
        `Zahlbar innerhalb von ${days === 1 ? 'einem Tag' : `${days} Tagen`} ab Rechnungsdatum ohne Abzug.`,
      accountHolder: 'Kontoinhaber',
      iban: 'IBAN',
      bic: 'BIC',
      bankName: 'Bank',
      reference: 'Verwendungszweck',
      qrCaption: 'Zahlen per QR-Code',
    },
    /** Each Station of the lines, once, with its Location. */
    stations: { title: 'Ladestationen' },
    page: (page: number, pages: number) => `Seite ${page} von ${pages}`,
  },

  /**
   * The correction document, the Cancellation Invoice: its name and the texts
   * that are its own (spec sections 13.2 and 13.4). Everything else it prints
   * with the texts of the Invoice.
   */
  cancellationInvoice: {
    title: 'Stornorechnung',
    fileName: (number: string) => `Stornorechnung-${number}.pdf`,
    /** Names the Invoice it cancels by number and date. */
    cancels: (number: string, date: string) =>
      `Stornorechnung zur Rechnung Nr. ${number} vom ${date}. Sie hebt die genannte Rechnung vollständig auf.`,
  },
}
