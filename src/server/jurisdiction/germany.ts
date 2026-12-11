import type { Language } from '../../shared/i18n/index.ts'
import type { MeteringStatement } from '../../shared/metering-statement.ts'
import type { InvoiceField, Jurisdiction } from './jurisdiction.ts'

/**
 * Germany: every rule, value and legally fixed text of this service that
 * follows from German law (spec sections 13.2 to 13.4). Nothing outside this
 * module knows a VAT rate, a Tax Regime, what an Invoice must contain or a
 * legal text. The wording is the Operator's and the tax advisor's to confirm.
 */

/**
 * Both names and addresses and a tax identifier of the Operator: what the
 * master data must hold under § 14 Abs. 4 UStG and, as the reduced list of a
 * Kleinunternehmer, under § 34a UStDV alike.
 */
const mandatoryInvoiceFields: readonly InvoiceField[] = [
  'operatorName',
  'operatorAddress',
  'operatorTaxIdentifier',
  'customerName',
  'customerAddress',
]

const ustIdNr = {
  scheme: 'ustIdNr',
  label: { de: 'USt-IdNr.', en: 'USt-IdNr. (VAT ID)' },
} as const

/**
 * The disclosure text of the Metering Statement "not stated", which the
 * others build on. The German texts were decided word for word (spec section
 * 13.4); none claims conformity with calibration law, and without a meter
 * serial number the bracket is left out.
 */
const readings = {
  de: (meter: string, name: string, serial: string | null) =>
    `Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand ${meter} der Ladestation ${name}${serial ? ` (Zählernummer ${serial})` : ''}. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen.`,
  en: (meter: string, name: string, serial: string | null) =>
    `The energy quantities are the difference between the end and start readings ${meter} of Station ${name}${serial ? ` (meter number ${serial})` : ''}. The readings were transmitted electronically by the Station and taken over without manual entry.`,
}

const disclosureText =
  (language: Language) =>
  ({
    name,
    meterSerialNumber,
    meteringStatement,
  }: {
    name: string
    meterSerialNumber: string | null
    meteringStatement: MeteringStatement
  }) => {
    const german = language === 'de'
    const text = (meter: string) => readings[language](meter, name, meterSerialNumber)
    switch (meteringStatement) {
      case 'conformityAssessedMeter':
        return `${text(german ? 'des konformitätsbewerteten Zählers (MID)' : 'of the conformity-assessed meter (MID)')} ${german ? 'Signierte Messdatensätze liegen nicht vor.' : 'Signed measurement records are not available.'}`
      case 'signedRecords':
        return `${text(german ? 'des Zählers' : 'of the meter')} ${german ? 'Signierte Messdatensätze der Ladestation stellt der Betreiber auf Anfrage bereit.' : "The operator provides the Station's signed measurement records on request."}`
      case 'notStated':
        return text(german ? 'des Zählers' : 'of the meter')
    }
  }

export const germany: Jurisdiction = {
  code: 'DE',
  country: 'DE',
  currency: 'EUR',

  taxRegimes: [
    {
      code: 'regularVat',
      name: { de: 'Regelbesteuerung', en: 'Regular VAT' },
      chargesVat: true,
      // The standard rate.
      vatCategory: 'S',
      notice: null,
      mandatoryInvoiceFields,
    },
    {
      // § 19 UStG. Tax shown by mistake is owed (§ 14c UStG): no rate and no amount anywhere.
      code: 'kleinunternehmer',
      name: { de: 'Kleinunternehmer (§ 19 UStG)', en: 'Kleinunternehmer (§ 19 UStG)' },
      chargesVat: false,
      // Exempt from VAT.
      vatCategory: 'E',
      notice: {
        de: 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
        en: 'No VAT is charged, in accordance with § 19 UStG (German small-business exemption).',
      },
      mandatoryInvoiceFields,
    },
  ],

  // Charging is a supply of goods at the standard rate.
  vatRate: {
    key: 'vatRate',
    name: { de: 'Umsatzsteuersatz', en: 'VAT rate' },
    unit: 'percent',
    dating: 'fromDay',
    source: '§ 12 Abs. 1 UStG',
    // The rate since the temporary reduction of 2020 ended.
    shipped: [{ validFrom: '2021-01-01', value: 1900 }],
  },

  // An Invoice needs one of the two.
  operatorTaxIdentifiers: [
    { scheme: 'steuernummer', label: { de: 'Steuernummer', en: 'Steuernummer (tax number)' } },
    ustIdNr,
  ],
  customerTaxIdentifiers: [{ ...ustIdNr, customerKinds: ['business'] }],

  cancellationInvoice: {
    // Never "Gutschrift".
    title: { de: 'Stornorechnung', en: 'Cancellation Invoice' },
    statement: {
      de: ({ number, date }) =>
        `Stornorechnung zur Rechnung Nr. ${number} vom ${date}. Sie hebt die genannte Rechnung vollständig auf.`,
      en: ({ number, date }) =>
        `Cancellation Invoice for Invoice no. ${number} of ${date}. It cancels that Invoice in full.`,
    },
  },
  // No constraint beyond the core's uniqueness.
  acceptsNumberFormat: () => true,

  statutoryCostBases: [
    {
      code: 'strompreispauschale',
      name: {
        de: 'Strompreispauschale',
        en: 'Strompreispauschale (statutory flat electricity price)',
      },
      values: {
        key: 'strompreispauschale',
        name: { de: 'Strompreispauschale', en: 'Strompreispauschale' },
        unit: 'pricePerKwh',
        dating: 'calendarYear',
        source: 'BMF-Schreiben vom 11. November 2025, BStBl 2025 I S. 1929',
        // Later years ship once they are verified from a primary source.
        shipped: [{ validFrom: '2026-01-01', value: 3400 }],
      },
      text: {
        de: (year, value) =>
          `Kostenbasis: Strompreispauschale ${year}, ${value} EUR je kWh (BMF-Schreiben vom 11. November 2025, BStBl 2025 I S. 1929).`,
        en: (year, value) =>
          `Cost basis: statutory flat electricity price (Strompreispauschale) ${year}, ${value} EUR per kWh (letter of the German Federal Ministry of Finance of 11 November 2025).`,
      },
    },
  ],
  chargingReceipt: {
    notAnInvoice: {
      de: 'Dieser Ladebeleg ist keine Rechnung im Sinne des § 14 UStG. Er weist keine Umsatzsteuer aus und begründet keine Zahlungsforderung.',
      en: 'This Charging Receipt is not an invoice within the meaning of § 14 UStG (German VAT Act). It shows no VAT and creates no payment claim.',
    },
    replacementNote: {
      de: ({ number, date }) => `Ersetzt Ladebeleg Nr. ${number} vom ${date}.`,
      en: ({ number, date }) => `Replaces Charging Receipt no. ${number} of ${date}.`,
    },
    // The calendar year.
    lastDayOfReceiptPeriod: (day) => `${day.slice(0, 4)}-12-31`,
  },

  retentionPeriods: {
    invoice: {
      key: 'retentionInvoice',
      name: {
        de: 'Aufbewahrungsfrist für Rechnungen und Stornorechnungen',
        en: 'Retention Period of Invoices and Cancellation Invoices',
      },
      unit: 'years',
      dating: 'fromDay',
      source: '§ 14b UStG',
      shipped: [{ validFrom: '2025-01-01', value: 8 }],
    },
    chargingReceipt: {
      key: 'retentionChargingReceipt',
      name: {
        de: 'Aufbewahrungsfrist für Ladebelege',
        en: 'Retention Period of Charging Receipts',
      },
      unit: 'years',
      dating: 'fromDay',
      // As a business letter.
      source: '§ 147 AO',
      shipped: [{ validFrom: '2025-01-01', value: 6 }],
    },
  },

  disclosureText: { de: disclosureText('de'), en: disclosureText('en') },
}
