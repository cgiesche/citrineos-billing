import type {
  InvoiceField,
  Jurisdiction,
  TaxIdentifierScheme,
  TaxRegime,
} from '../jurisdiction/jurisdiction.ts'
import { type Override, referenceValueOn } from './reference-values.ts'
import type { Day } from './rules.ts'

/**
 * Tax on an Invoice, as the core owns it (spec sections 4.1, 4.2 and 13.1):
 * the Tax Regime is a dated setting of the Operator, and the day a
 * Transaction ended decides its regime and its VAT rate. Which regimes and
 * rates there are is the Jurisdiction's.
 */

/** The Operator's choice of a Tax Regime from a day on. */
export type TaxRegimeSetting = { validFrom: Day; taxRegime: string }

/**
 * The Tax Regime in force on a day: the latest choice of the Operator that
 * begins on the day or before it, otherwise the first regime of the
 * Jurisdiction.
 */
export function taxRegimeOn(
  jurisdiction: Jurisdiction,
  settings: readonly TaxRegimeSetting[],
  day: Day,
): TaxRegime {
  let chosen: TaxRegimeSetting | undefined
  for (const setting of settings) {
    if (setting.validFrom <= day && (!chosen || setting.validFrom > chosen.validFrom))
      chosen = setting
  }
  if (!chosen) return jurisdiction.taxRegimes[0]
  const regime = jurisdiction.taxRegimes.find(({ code }) => code === chosen.taxRegime)
  if (!regime)
    throw new Error(`the Jurisdiction ${jurisdiction.code} has no Tax Regime ${chosen.taxRegime}`)
  return regime
}

/**
 * The days one Tax Regime is in force without a break: from a switch day, or
 * from the beginning, to the day before the next switch, or without an end.
 */
export type RegimeSpan = { regime: TaxRegime; from: Day | null; to: Day | null }

const dayBefore = (day: Day): Day =>
  new Date(new Date(`${day}T00:00:00Z`).getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

/**
 * The span of the Tax Regime in force on a day. A choice of the regime that
 * is in force already is no switch.
 */
export function regimeSpanOn(
  jurisdiction: Jurisdiction,
  settings: readonly TaxRegimeSetting[],
  day: Day,
): RegimeSpan {
  const span: RegimeSpan = {
    regime: taxRegimeOn(jurisdiction, settings, day),
    from: null,
    to: null,
  }
  const choices = [...settings].sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  let inForce = jurisdiction.taxRegimes[0].code
  for (const { validFrom, taxRegime } of choices) {
    if (taxRegime === inForce) continue
    inForce = taxRegime
    if (validFrom <= day) span.from = validFrom
    else {
      span.to = dayBefore(validFrom)
      break
    }
  }
  return span
}

/** The tax of one line: decided by the day its Transaction ended. */
export type LineTax = {
  taxRegime: string
  /** UNCL 5305. */
  vatCategory: string
  /** In basis points. Absent under a Tax Regime without VAT, and while the rate is missing. */
  vatRateBasisPoints: number | null
  /** The Override the rate came from, where it is not the shipped one. */
  vatRateOverrideId: string | null
  /** The regime has VAT, but the rate has neither a shipped value nor an Override for the day. */
  vatRateMissing: boolean
}

export type TaxRules = {
  jurisdiction: Jurisdiction
  taxRegimes: readonly TaxRegimeSetting[]
  overrides: readonly Override[]
}

/** The tax of a Transaction that ended on a day. */
export function lineTaxOn(endDay: Day, rules: TaxRules): LineTax {
  const regime = taxRegimeOn(rules.jurisdiction, rules.taxRegimes, endDay)
  const base = { taxRegime: regime.code, vatCategory: regime.vatCategory }
  if (!regime.chargesVat)
    return { ...base, vatRateBasisPoints: null, vatRateOverrideId: null, vatRateMissing: false }
  const rate = referenceValueOn(rules.jurisdiction.vatRate, rules.overrides, endDay)
  return {
    ...base,
    vatRateBasisPoints: rate?.value ?? null,
    vatRateOverrideId: rate?.overrideId ?? null,
    vatRateMissing: rate === undefined,
  }
}

type Party = { name: string; street: string; postalCode: string; city: string; country: string }

const hasAddress = (party: Party) =>
  [party.street, party.postalCode, party.city, party.country].every((part) => part.trim() !== '')

/**
 * Which of the master data a Tax Regime makes mandatory an Invoice still
 * lacks (spec sections 5.4 and 13.2).
 */
export function missingInvoiceFields(
  mandatory: readonly InvoiceField[],
  operatorTaxIdentifiers: readonly TaxIdentifierScheme[],
  operator: Party & { taxIdentifiers: readonly { scheme: string; value: string }[] },
  customer: Party,
): InvoiceField[] {
  const present: Record<InvoiceField, boolean> = {
    operatorName: operator.name.trim() !== '',
    operatorAddress: hasAddress(operator),
    operatorTaxIdentifier: operator.taxIdentifiers.some(
      ({ scheme, value }) =>
        value.trim() !== '' &&
        operatorTaxIdentifiers.some((declared) => declared.scheme === scheme),
    ),
    customerName: customer.name.trim() !== '',
    customerAddress: hasAddress(customer),
  }
  return mandatory.filter((field) => !present[field])
}
