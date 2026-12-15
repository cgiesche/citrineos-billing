import type { Language } from '../../shared/i18n/index.ts'

/**
 * The texts of a Charging Receipt that no law fixes, the core's own in every
 * Jurisdiction and in every language a document can have. They include the
 * Cost Basis block of the two methods of the core (spec section 13.4). The
 * not-an-invoice statement and the wording of a statutory Cost Basis are not
 * here: they come from the Jurisdiction. What a Charging Receipt shares with
 * an Invoice, such as its column headers, it takes from the texts of the
 * Invoice.
 */

const german = {
  title: 'Ladebeleg',
  /** The name of the PDF file; a Draft has no number. */
  fileName: (number: string | null) => `Ladebeleg-${number ?? 'Entwurf'}.pdf`,
  number: 'Belegnummer',
  date: 'Belegdatum',
  period: 'Belegzeitraum',
  vehicle: 'Fahrzeug',
  /** Names the Operator where it is not the sender. */
  issuer: 'Aussteller',
  /** What the lines of a calendar month add up to; the month comes written out. */
  subtotal: (month: string) => `Zwischensumme ${month}`,
  totalQuantity: 'Gesamtmenge',
  total: 'Gesamtbetrag',
  costBasis: {
    householdSupplierPrice:
      'Kostenbasis: Strompreis des Haushalts. Der Preis je kWh wurde dem Stromliefervertrag des Haushalts entnommen und vom Aussteller erfasst. Der Vertrag ist dem Arbeitgeber auf Verlangen vorzulegen.',
    /** One household supplier price with the day it is valid from. */
    householdPrice: (date: string, price: string) => `ab ${date}: ${price} je kWh`,
    quantityOnly:
      'Dieser Ladebeleg weist nur Energiemengen aus. Die Bewertung bleibt dem Arbeitgeber überlassen.',
  },
}

type ChargingReceiptTexts = typeof german

const english: ChargingReceiptTexts = {
  title: 'Charging Receipt',
  fileName: (number) => `Charging-Receipt-${number ?? 'Draft'}.pdf`,
  number: 'Receipt number',
  date: 'Receipt date',
  period: 'Receipt Period',
  vehicle: 'Vehicle',
  issuer: 'Issuer',
  subtotal: (month) => `Subtotal ${month}`,
  totalQuantity: 'Total quantity',
  total: 'Total',
  costBasis: {
    householdSupplierPrice:
      "Cost basis: the household's electricity price. The price per kWh was taken from the household's electricity supply contract and entered by the issuer. The contract is to be shown to the employer on request.",
    householdPrice: (date, price) => `from ${date}: ${price} per kWh`,
    quantityOnly:
      'This Charging Receipt states energy quantities only. Valuation is left to the employer.',
  },
}

/** The texts by the language of the document. A document has one language. */
export const chargingReceiptTexts: Record<Language, ChargingReceiptTexts> = {
  de: german,
  en: english,
}
