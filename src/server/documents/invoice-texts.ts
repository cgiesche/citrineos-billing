/**
 * The texts of an Invoice that no law fixes: titles, labels and column
 * headers, the core's own in every Jurisdiction. They exist in German only
 * until documents are issued in English. Legally fixed texts are not here:
 * they come from the Jurisdiction.
 */

type Address = {
  name: string
  /** A second name line, where the party has one. */
  nameLine2?: string
  street: string
  postalCode: string
  city: string
  country: string
}

const regions = new Intl.DisplayNames('de', { type: 'region' })

/**
 * A postal address as printed: the country only where it is not the one of
 * the Jurisdiction.
 */
export function addressLines(party: Address, homeCountry: string): string[] {
  const country = party.country.trim().toUpperCase()
  return [
    party.name,
    party.nameLine2 ?? '',
    party.street,
    `${party.postalCode} ${party.city}`.trim(),
    country === '' || country === homeCountry ? '' : (regions.of(country) ?? country),
  ].filter((line) => line !== '')
}

export const invoiceTexts = {
  /** How dates, numbers and money are written on a German document. */
  locale: 'de-DE',
  title: 'Rechnung',
  draftWatermark: 'ENTWURF',
  /** The name of the PDF file; a Draft has no number. */
  fileName: (number: string | null) => `Rechnung-${number ?? 'Entwurf'}.pdf`,
  /** The name of the PDF file of a correction document, after the name the Jurisdiction gives it. */
  correctionFileName: (title: string, number: string) => `${title}-${number}.pdf`,
  number: 'Rechnungsnummer',
  date: 'Rechnungsdatum',
  customerNumber: 'Kundennummer',
  /** The Customer Reference. */
  customerReference: 'Ihr Zeichen',
  period: 'Abrechnungszeitraum',
  /** Type of the supply; the Billing Period serves as its time. */
  supply: 'Lieferung von Ladestrom. Der Abrechnungszeitraum ist der Leistungszeitraum.',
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
    unitPrice: 'Preis je kWh',
    flatFee: 'Pauschale',
    amount: 'Betrag',
    /** Under a Tax Regime with VAT the headers state the Price Kind. */
    gross: (header: string) => `${header} (inkl. USt.)`,
    net: (header: string) => `${header} (exkl. USt.)`,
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
  stations: {
    title: 'Ladestationen',
    /** A meter serial number as printed beside the name of its Station. */
    meterSerialNumber: (number: string) => `Zählernummer ${number}`,
  },
  page: (page: number, pages: number) => `Seite ${page} von ${pages}`,
}

/** The language of every document so far. */
export const DOCUMENT_LANGUAGE = 'de'
