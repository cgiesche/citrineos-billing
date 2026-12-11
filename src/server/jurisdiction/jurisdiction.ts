import type { CustomerKind } from '../../shared/customer-kind.ts'
import type { Language } from '../../shared/i18n/index.ts'
import type { MeteringStatement } from '../../shared/metering-statement.ts'
import type { Day } from '../billing/rules.ts'

/**
 * The Jurisdiction interface (spec section 13.1, ADR 0009): everything that
 * depends on a country's law. One code module per Jurisdiction implements it
 * and ships with the service; the core talks to this interface only and
 * holds no rule, value or legal text of any country.
 */

/**
 * A legally fixed text or name in every language the service offers. A
 * Jurisdiction that lacks one in any language does not compile.
 */
export type InEveryLanguage<T> = { readonly [L in Language]: T }

/**
 * What an Invoice can be made to need of the master data before Issue. The
 * Jurisdiction picks from these per Tax Regime; the core checks them.
 */
export type InvoiceField =
  | 'operatorName'
  | 'operatorAddress'
  /** One of the Operator's tax identifiers the Jurisdiction declares. */
  | 'operatorTaxIdentifier'
  | 'customerName'
  | 'customerAddress'

/** One way of charging VAT the Jurisdiction defines. */
export type TaxRegime = {
  code: string
  name: InEveryLanguage<string>
  /**
   * Whether an Invoice shows VAT. Without it there is one total and no rate
   * and no tax amount anywhere, and the Price Kind has no effect.
   */
  chargesVat: boolean
  /** UNCL 5305: the VAT category of every line, e.g. `S` or `E`. */
  vatCategory: string
  /** Printed on every Invoice and Cancellation Invoice under the regime. */
  notice: InEveryLanguage<string> | null
  /** The master data an Invoice under the regime cannot be issued without. */
  mandatoryInvoiceFields: readonly InvoiceField[]
}

/** A tax identifier a party can have. */
export type TaxIdentifierScheme = {
  scheme: string
  /** As printed in front of the value, and as the field is named. */
  label: InEveryLanguage<string>
}

/**
 * In what a Reference Value is counted, always as a whole number: a rate in
 * basis points (1900 is 19 %), a price per kWh in ten-thousandths of the
 * currency unit, or whole years.
 */
export type ReferenceValueUnit = 'percent' | 'pricePerKwh' | 'years'

/**
 * The Reference Values of one kind, as the release ships them. Dated from a
 * day, a value holds until the next one begins; dated by calendar year, it
 * holds for the year of its `validFrom`, which is a 1 January, and a year
 * without a value has none.
 */
export type ReferenceValueSeries = {
  key: string
  name: InEveryLanguage<string>
  unit: ReferenceValueUnit
  dating: 'fromDay' | 'calendarYear'
  /** Where the law or the authority publishes it. */
  source: string
  shipped: readonly { validFrom: Day; value: number }[]
}

/** A Cost Basis method the law of the Jurisdiction adds to the two of the core. */
export type StatutoryCostBasis = {
  code: string
  name: InEveryLanguage<string>
  /** Its value per kWh. */
  values: ReferenceValueSeries
  /** The Cost Basis block of a Charging Receipt; the value comes written out as a number. */
  text: InEveryLanguage<(year: number, value: string) => string>
}

export type NumberRangeName = 'invoice' | 'chargingReceipt'

export type Jurisdiction = {
  /** What the configuration names and every issued document records. */
  code: string
  /** ISO 3166: an address there is printed without its country. */
  country: string
  /** ISO 4217: the one currency of the instance. */
  currency: string

  /**
   * The Tax Regimes. The first is in force for as long as the Operator has
   * chosen none.
   */
  taxRegimes: readonly [TaxRegime, ...TaxRegime[]]
  /** The VAT rate of the supply of charging current. */
  vatRate: ReferenceValueSeries

  /** The tax identifiers of the Operator. */
  operatorTaxIdentifiers: readonly TaxIdentifierScheme[]
  /** The tax identifiers of a Customer, each for the kinds of Customer that can have it. */
  customerTaxIdentifiers: readonly (TaxIdentifierScheme & {
    customerKinds: readonly CustomerKind[]
  })[]

  /** The correction document of an Invoice: its name and its required text. */
  cancellationInvoice: {
    title: InEveryLanguage<string>
    /** Names the Invoice it cancels by number and date, the date as printed. */
    statement: InEveryLanguage<(original: { number: string; date: string }) => string>
  }
  /** The Jurisdiction's own check on a number format, beyond the core's uniqueness. */
  acceptsNumberFormat(
    range: NumberRangeName,
    format: { prefix: string; withYear: boolean },
  ): boolean

  /** The statutory Cost Basis options, with their yearly values and wording. */
  statutoryCostBases: readonly StatutoryCostBasis[]
  chargingReceipt: {
    /** The not-an-invoice statement with the legal reference. */
    notAnInvoice: InEveryLanguage<string>
    /**
     * Printed on a Charging Receipt that replaces a withdrawn one, which it
     * names by number and date, the date as printed.
     */
    replacementNote: InEveryLanguage<(replaced: { number: string; date: string }) => string>
    /** The last day a Receipt Period that holds this day may reach: the boundary it must not cross. */
    lastDayOfReceiptPeriod(day: Day): Day
  }

  /** How long an issued document is kept, in years from the end of the year of Issue. */
  retentionPeriods: { invoice: ReferenceValueSeries; chargingReceipt: ReferenceValueSeries }

  /** The measured-value disclosure text of a Station, by its Metering Statement. */
  disclosureText: InEveryLanguage<
    (station: {
      name: string
      meterSerialNumber: string | null
      meteringStatement: MeteringStatement
    }) => string
  >
}

/** Every series of Reference Values a Jurisdiction ships: what an Override can replace. */
export function referenceValueSeriesOf(jurisdiction: Jurisdiction): ReferenceValueSeries[] {
  return [
    jurisdiction.vatRate,
    ...jurisdiction.statutoryCostBases.map((costBasis) => costBasis.values),
    jurisdiction.retentionPeriods.invoice,
    jurisdiction.retentionPeriods.chargingReceipt,
  ]
}
