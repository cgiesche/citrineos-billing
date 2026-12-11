import {
  billedQuantityWh,
  type Day,
  dayOf,
  extractVat,
  lineAmountCents,
  type MeterReadings,
  parseUnitPrice,
  priceVersionFor,
} from '../billing/rules.ts'
import type { LineTax } from '../billing/tax.ts'
import type { VatBreakdownEntry } from '../db/schema.ts'

/** What a line shows of its Transaction, before any price. */
export type LineSource = MeterReadings & {
  transactionId: string
  startedAt: Date
  endedAt: Date | null
  stationName: string
  /** The Label of the Authorization. */
  label: string
}

/** Quantity, price and amount of a line: calculated on a Draft, frozen at Issue. */
export type LinePrice = {
  quantityWh: number
  /** In ten-thousandths of the currency unit. */
  unitPriceE4: number
  /** The flat fee of the Transaction; 0 where the Price Version has none. */
  flatFeeCents: number
  priceVersionId: string
  amountCents: number
} & LineTax

/** A line; without `priced` it has no amount and keeps its Draft from Issue. */
export type PricedLine = LineSource & { priced: LinePrice | undefined }

/**
 * The totals of an Invoice. Under a Tax Regime without VAT there is one
 * total: `grossCents`, with no VAT and no VAT block.
 */
export type InvoiceTotals = {
  grossCents: number
  vatCents: number
  netCents: number
  vatBreakdown: VatBreakdownEntry[]
}

/** The prices of a Tariff from a day on. */
export type PriceVersion = {
  id: string
  validFrom: Day
  /** Per kWh, a decimal number with up to 4 decimals. */
  energyPrice: string
  /** Per Transaction; 0 for none. */
  flatFeeCents: number
}

type PricingRules<S> = {
  /** The Price Versions of the Tariff that applies to the Transaction of a line. */
  priceVersionsOf: (source: S) => readonly PriceVersion[]
  timeZone: string
  /** The tax of a Transaction that ended on a day: its Tax Regime and its VAT rate. */
  taxOn: (endDay: Day) => LineTax
}

/**
 * Prices the lines of an Invoice with gross prices, in the order of their
 * start times. The start day of a Transaction decides its Price Version, which
 * prices the whole Transaction; the end day decides its Tax Regime and its VAT
 * rate (spec section 4.1).
 */
export function priceLines<S extends LineSource>(
  sources: readonly S[],
  rules: PricingRules<S>,
): (S & PricedLine)[] {
  return [...sources]
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    .map((source) => ({ ...source, priced: priceOf(source, rules) }))
}

function priceOf<S extends LineSource>(source: S, rules: PricingRules<S>): LinePrice | undefined {
  const quantityWh = billedQuantityWh(source)
  const version = priceVersionFor(
    dayOf(source.startedAt, rules.timeZone),
    rules.priceVersionsOf(source),
  )
  const unitPriceE4 = version && parseUnitPrice(version.energyPrice)
  if (!quantityWh || !version || unitPriceE4 === undefined || !source.endedAt) return undefined
  return {
    quantityWh,
    unitPriceE4,
    flatFeeCents: version.flatFeeCents,
    priceVersionId: version.id,
    amountCents: lineAmountCents(quantityWh, unitPriceE4, version.flatFeeCents),
    ...rules.taxOn(dayOf(source.endedAt, rules.timeZone)),
  }
}

/**
 * The totals of an Invoice with gross prices: the lines are summed, and the
 * VAT is extracted once per rate from the sum (ADR 0003), which gives one VAT
 * block per rate. A line without a VAT rate, as every line under a Tax Regime
 * without VAT is, counts into the total and into no VAT block.
 */
export function invoiceTotals(lines: readonly PricedLine[]): InvoiceTotals {
  const grossByRate = new Map<string, { category: string; rate: number; grossCents: number }>()
  let withoutVatCents = 0
  for (const { priced } of lines) {
    if (!priced) continue
    if (priced.vatRateBasisPoints === null) {
      withoutVatCents += priced.amountCents
      continue
    }
    const key = `${priced.vatCategory} ${priced.vatRateBasisPoints}`
    const block = grossByRate.get(key) ?? {
      category: priced.vatCategory,
      rate: priced.vatRateBasisPoints,
      grossCents: 0,
    }
    block.grossCents += priced.amountCents
    grossByRate.set(key, block)
  }
  const vatBreakdown = [...grossByRate.values()]
    .sort((a, b) => a.rate - b.rate)
    .map(({ category, rate, grossCents }) => ({
      category,
      rateBasisPoints: rate,
      grossCents,
      ...extractVat(grossCents, rate),
    }))
  const sum = (pick: (entry: VatBreakdownEntry) => number) =>
    vatBreakdown.reduce((total, entry) => total + pick(entry), 0)
  return {
    grossCents: sum((entry) => entry.grossCents) + withoutVatCents,
    vatCents: sum((entry) => entry.vatCents),
    netCents: sum((entry) => entry.netCents) + withoutVatCents,
    vatBreakdown,
  }
}
