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
  priceVersionId: string
  amountCents: number
  vatCategory: string
  vatRateBasisPoints: number
}

/** A line; without `priced` it has no amount and keeps its Draft from Issue. */
export type PricedLine = LineSource & { priced: LinePrice | undefined }

export type InvoiceTotals = {
  grossCents: number
  vatCents: number
  netCents: number
  vatBreakdown: VatBreakdownEntry[]
}

type PricingRules = {
  /** The Price Versions of the Tariff. */
  priceVersions: readonly { id: string; validFrom: Day; energyPrice: string }[]
  timeZone: string
  vat: { category: string; rateBasisPointsOn: (day: Day) => number }
}

/**
 * Prices the lines of an Invoice with gross prices, in the order of their
 * start times. The start day of a Transaction decides its Price Version, the
 * end day its VAT rate (spec section 4.1).
 */
export function priceLines<S extends LineSource>(
  sources: readonly S[],
  rules: PricingRules,
): (S & PricedLine)[] {
  return [...sources]
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    .map((source) => ({ ...source, priced: priceOf(source, rules) }))
}

function priceOf(source: LineSource, rules: PricingRules): LinePrice | undefined {
  const quantityWh = billedQuantityWh(source)
  const version = priceVersionFor(dayOf(source.startedAt, rules.timeZone), rules.priceVersions)
  const unitPriceE4 = version && parseUnitPrice(version.energyPrice)
  if (!quantityWh || !version || unitPriceE4 === undefined || !source.endedAt) return undefined
  return {
    quantityWh,
    unitPriceE4,
    priceVersionId: version.id,
    amountCents: lineAmountCents(quantityWh, unitPriceE4),
    vatCategory: rules.vat.category,
    vatRateBasisPoints: rules.vat.rateBasisPointsOn(dayOf(source.endedAt, rules.timeZone)),
  }
}

/**
 * The totals of an Invoice with gross prices: the lines are summed, and the
 * VAT is extracted once per rate from the sum (ADR 0003).
 */
export function invoiceTotals(lines: readonly PricedLine[]): InvoiceTotals {
  const grossByRate = new Map<string, { category: string; rate: number; grossCents: number }>()
  for (const { priced } of lines) {
    if (!priced) continue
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
    grossCents: sum((entry) => entry.grossCents),
    vatCents: sum((entry) => entry.vatCents),
    netCents: sum((entry) => entry.netCents),
    vatBreakdown,
  }
}
