import type { Language } from '../../shared/i18n/index.ts'

/**
 * The texts of an Invoice that no law fixes: titles, labels and column
 * headers, the core's own in every Jurisdiction, in every language a
 * document can have. Legally fixed texts are not here: they come from the
 * Jurisdiction.
 */

type Address = {
  name: string
  /** A second name line, where the party has one. */
  nameLine2?: string
  /** The contact person of a business Customer, where it has one. */
  contactPerson?: string
  street: string
  postalCode: string
  city: string
  country: string
}

const regions: Record<Language, Intl.DisplayNames> = {
  de: new Intl.DisplayNames('de', { type: 'region' }),
  en: new Intl.DisplayNames('en', { type: 'region' }),
}

/**
 * A postal address as printed: the country only where it is not the one of
 * the Jurisdiction, named in the language of the document.
 */
export function addressLines(party: Address, homeCountry: string, language: Language): string[] {
  const country = party.country.trim().toUpperCase()
  return [
    party.name,
    party.nameLine2 ?? '',
    party.contactPerson ?? '',
    party.street,
    `${party.postalCode} ${party.city}`.trim(),
    country === '' || country === homeCountry ? '' : (regions[language].of(country) ?? country),
  ].filter((line) => line !== '')
}

const german = {
  /** How dates, numbers and money are written on the document. */
  locale: 'de-DE',
  title: 'Rechnung',
  draftWatermark: 'ENTWURF',
  /** The name of the PDF file; a Draft has no number. */
  fileName: (number: string | null) => `Rechnung-${number ?? 'Entwurf'}.pdf`,
  number: 'Rechnungsnummer',
  date: 'Rechnungsdatum',
  customerNumber: 'Kundennummer',
  /** The Customer Reference. */
  customerReference: 'Ihr Zeichen',
  /** A tax identifier of the Customer, told apart from the Operator's by its label. */
  customerIdentifier: (label: string) => `${label} (Kunde)`,
  period: 'Abrechnungszeitraum',
  /** Type of the supply; the Billing Period serves as its time. */
  supply: 'Lieferung von Ladestrom. Der Abrechnungszeitraum ist der Leistungszeitraum.',
  /** The labels of the sender block; a website needs none. */
  contact: { email: 'E-Mail', phone: 'Telefon' },
  columns: {
    position: 'Pos.',
    start: 'Beginn',
    end: 'Ende',
    station: 'Ladestation',
    label: 'Autorisierung',
    meterReadings: 'Zählerstand (kWh)',
    startAndEnd: 'Beginn / Ende',
    quantity: 'Menge (kWh)',
    unitPrice: 'Preis je kWh',
    flatFee: 'Pauschale',
    amount: 'Betrag',
    /** Under a Tax Regime with VAT the headers state the Price Kind, never broken in two. */
    gross: (header: string) => `${header} (inkl.\u00a0USt.)`,
    net: (header: string) => `${header} (exkl.\u00a0USt.)`,
  },
  totals: {
    /** The one total under a Tax Regime without VAT. */
    total: 'Gesamtbetrag',
    gross: 'Gesamtbetrag (brutto)',
    includedVat: (rate: string) => `darin enthaltene Umsatzsteuer (${rate})`,
    net: 'Nettobetrag',
    /** Where an Invoice has two VAT rates: what of the total falls under one of them. */
    grossAtRate: (rate: string) => `davon zu ${rate} (brutto)`,
    netAtRate: (rate: string) => `Nettobetrag zu ${rate}`,
    /** On an Invoice with net prices: what the lines add up to, and the VAT added to it. */
    netSum: 'Summe (netto)',
    addedVat: (rate: string) => `zuzüglich Umsatzsteuer (${rate})`,
    netSumAtRate: (rate: string) => `davon zu ${rate} (netto)`,
  },
  /** The payment block: by when and how to pay. */
  payment: {
    title: 'Zahlung',
    payableBy: (date: string) => `Zahlbar bis zum ${date} ohne Abzug.`,
    payableImmediately: 'Zahlbar sofort ohne Abzug.',
    accountHolder: 'Kontoinhaber',
    iban: 'IBAN',
    bic: 'BIC',
    bankName: 'Bank',
    reference: 'Verwendungszweck',
    qrCaption: 'Zahlen per QR-Code',
  },
  /** One of several EVSEs of a Station, where it has no public EVSE ID. */
  evse: (number: number) => `Ladepunkt ${number}`,
  /** Each Station of the lines, once, with its Location. */
  stations: {
    title: 'Ladestationen',
  },
  page: (page: number, pages: number) => `Seite ${page} von ${pages}`,
}

type InvoiceTexts = typeof german

const english: InvoiceTexts = {
  // Day before month and a 24-hour clock, as a reader in Europe expects them.
  locale: 'en-GB',
  title: 'Invoice',
  draftWatermark: 'DRAFT',
  fileName: (number) => `Invoice-${number ?? 'Draft'}.pdf`,
  number: 'Invoice number',
  date: 'Invoice date',
  customerNumber: 'Customer Number',
  customerReference: 'Your reference',
  customerIdentifier: (label) => `${label} (Customer)`,
  period: 'Billing Period',
  supply: 'Supply of charging current. The Billing Period is the period of supply.',
  contact: { email: 'Email', phone: 'Phone' },
  columns: {
    position: 'No.',
    start: 'Start',
    end: 'End',
    station: 'Station',
    label: 'Authorization',
    meterReadings: 'Reading (kWh)',
    startAndEnd: 'Start / End',
    quantity: 'Quantity (kWh)',
    unitPrice: 'Price per kWh',
    flatFee: 'Flat fee',
    amount: 'Amount',
    gross: (header) => `${header} (incl.\u00a0VAT)`,
    net: (header) => `${header} (excl.\u00a0VAT)`,
  },
  totals: {
    total: 'Total',
    gross: 'Total (gross)',
    includedVat: (rate) => `VAT included (${rate})`,
    net: 'Net amount',
    grossAtRate: (rate) => `of which at ${rate} (gross)`,
    netAtRate: (rate) => `Net amount at ${rate}`,
    netSum: 'Net sum',
    addedVat: (rate) => `plus VAT (${rate})`,
    netSumAtRate: (rate) => `of which at ${rate} (net)`,
  },
  payment: {
    title: 'Payment',
    payableBy: (date) => `Payable by ${date} without deduction.`,
    payableImmediately: 'Payable immediately without deduction.',
    accountHolder: 'Account holder',
    iban: 'IBAN',
    bic: 'BIC',
    bankName: 'Bank',
    reference: 'Payment reference',
    qrCaption: 'Pay by QR code',
  },
  evse: (number) => `Charge point ${number}`,
  stations: {
    title: 'Stations',
  },
  page: (page, pages) => `Page ${page} of ${pages}`,
}

/** The texts by the language of the document. A document has one language. */
export const invoiceTexts: Record<Language, InvoiceTexts> = { de: german, en: english }

/**
 * Where a Transaction took place, as a line prints it: the Station and below
 * it the public EVSE ID, or else the number of the EVSE where the Station has
 * several.
 */
export function stationOfLine(
  line: { stationName: string; evseId: string | null; evseNumber: number | null },
  texts: InvoiceTexts,
): string {
  const evse = line.evseId ?? (line.evseNumber === null ? null : texts.evse(line.evseNumber))
  return evse === null ? line.stationName : `${line.stationName}\n${evse}`
}

/**
 * The name of the PDF file of a correction document, after the name the
 * Jurisdiction gives it in the language of the document.
 */
export const correctionFileName = (title: string, number: string) =>
  `${title.trim().replace(/\s+/g, '-')}-${number}.pdf`
