import type { Jurisdiction } from '../../src/server/jurisdiction/jurisdiction.ts'

/**
 * A Jurisdiction that exists in the test suite only (spec section 13.1): a
 * made-up country with its own rates, Tax Regimes, identifiers, currency and
 * another name for the correction document. The core's tests pass with it,
 * which proves that the core holds no German rule.
 */
export const fictional: Jurisdiction = {
  code: 'ZZ',
  country: 'ZZ',
  // ISO 4217 reserves it for testing.
  currency: 'XTS',

  taxRegimes: [
    {
      code: 'standard',
      name: { de: 'Normalabgabe', en: 'Standard levy' },
      chargesVat: true,
      vatCategory: 'S',
      notice: null,
      // Neither a tax identifier nor the address of the Customer.
      mandatoryInvoiceFields: ['operatorName', 'operatorAddress', 'customerName'],
    },
    {
      code: 'levyFree',
      name: { de: 'Abgabenfrei', en: 'Levy-free' },
      chargesVat: false,
      vatCategory: 'O',
      notice: {
        de: 'Abgabenfrei nach Artikel 7 des Abgabengesetzes von Testland.',
        en: 'Levy-free under article 7 of the Testland Levy Act.',
      },
      mandatoryInvoiceFields: ['operatorName', 'operatorTaxIdentifier', 'customerName'],
    },
  ],
  vatRate: {
    key: 'levyRate',
    name: { de: 'Abgabensatz', en: 'Levy rate' },
    unit: 'percent',
    dating: 'fromDay',
    source: 'Abgabengesetz von Testland, Artikel 3',
    shipped: [
      { validFrom: '2026-01-01', value: 1000 },
      { validFrom: '2027-01-01', value: 1250 },
    ],
  },

  operatorTaxIdentifiers: [
    { scheme: 'registryNumber', label: { de: 'Registernummer', en: 'Registry number' } },
  ],
  customerTaxIdentifiers: [],

  cancellationInvoice: {
    title: { de: 'Rücknahmebeleg', en: 'Reversal Note' },
    statement: {
      de: ({ number, date }) => `Rücknahmebeleg zur Rechnung ${number} vom ${date}.`,
      en: ({ number, date }) => `Reversal Note for Invoice ${number} of ${date}.`,
    },
  },
  // An Invoice number of Testland starts with a letter.
  acceptsNumberFormat: (range, format) => range !== 'invoice' || /^[A-Za-z]/.test(format.prefix),

  statutoryCostBases: [
    {
      code: 'officialPrice',
      name: { de: 'Amtlicher Strompreis', en: 'Official electricity price' },
      values: {
        key: 'officialPrice',
        name: { de: 'Amtlicher Strompreis', en: 'Official electricity price' },
        unit: 'pricePerKwh',
        dating: 'calendarYear',
        source: 'Amtsblatt von Testland',
        shipped: [{ validFrom: '2026-01-01', value: 2500 }],
      },
      text: {
        de: (year, value) => `Amtlicher Strompreis ${year}: ${value} je kWh.`,
        en: (year, value) => `Official electricity price ${year}: ${value} per kWh.`,
      },
    },
  ],
  chargingReceipt: {
    notAnInvoice: {
      de: 'Dieser Ladebeleg ist keine Rechnung nach dem Abgabengesetz von Testland.',
      en: 'This Charging Receipt is not an invoice under the Testland Levy Act.',
    },
    replacementNote: {
      de: ({ number, date }) => `Tritt an die Stelle des Ladebelegs ${number} vom ${date}.`,
      en: ({ number, date }) => `Takes the place of Charging Receipt ${number} of ${date}.`,
    },
    // The calendar month.
    lastDayOfReceiptPeriod: (day) => {
      const [year, month] = day.split('-').map(Number) as [number, number]
      return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
    },
  },

  retentionPeriods: {
    invoice: {
      key: 'retentionInvoice',
      name: { de: 'Aufbewahrungsfrist für Rechnungen', en: 'Retention Period of Invoices' },
      unit: 'years',
      dating: 'fromDay',
      source: 'Abgabengesetz von Testland, Artikel 12',
      shipped: [{ validFrom: '2026-01-01', value: 5 }],
    },
    chargingReceipt: {
      key: 'retentionChargingReceipt',
      name: {
        de: 'Aufbewahrungsfrist für Ladebelege',
        en: 'Retention Period of Charging Receipts',
      },
      unit: 'years',
      dating: 'fromDay',
      source: 'Abgabengesetz von Testland, Artikel 12',
      shipped: [{ validFrom: '2026-01-01', value: 3 }],
    },
  },

  disclosureText: {
    de: ({ name }) => `Die Mengen stammen vom Zähler der Ladestation ${name} in Testland.`,
    en: ({ name }) => `The quantities come from the meter of Station ${name} in Testland.`,
  },
}
